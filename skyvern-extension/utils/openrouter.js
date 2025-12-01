/**
 * OpenRouter API Client
 * Handles all LLM calls with automatic parameter tuning
 */

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

// Task-specific parameter presets
const TASK_PRESETS = {
  // For action planning - needs precise, deterministic output
  action_planning: {
    temperature: 0.1,
    top_p: 0.9,
    max_tokens: 4096,
  },
  // For data extraction - balanced creativity and precision
  data_extraction: {
    temperature: 0.3,
    top_p: 0.95,
    max_tokens: 8192,
  },
  // For form filling - very deterministic
  form_filling: {
    temperature: 0.05,
    top_p: 0.85,
    max_tokens: 2048,
  },
  // For general navigation decisions
  navigation: {
    temperature: 0.2,
    top_p: 0.9,
    max_tokens: 4096,
  },
  // For understanding page content
  analysis: {
    temperature: 0.4,
    top_p: 0.95,
    max_tokens: 4096,
  },
  // Default preset
  default: {
    temperature: 0.2,
    top_p: 0.9,
    max_tokens: 4096,
  }
};

export class OpenRouterClient {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.model = 'openrouter/auto';
    this.conversationHistory = [];
  }

  setApiKey(apiKey) {
    this.apiKey = apiKey;
  }

  clearHistory() {
    this.conversationHistory = [];
  }

  /**
   * Get task-specific parameters
   */
  getTaskParams(taskType) {
    return TASK_PRESETS[taskType] || TASK_PRESETS.default;
  }

  /**
   * Build the system prompt for agentic browsing
   */
  buildSystemPrompt() {
    return `You are Skyvern, an AI browser automation agent. You help users navigate websites and complete tasks by analyzing the current page state and deciding on actions to take.

CAPABILITIES:
You can perform these actions on web pages:
- CLICK: Click on an element (requires element_id)
- INPUT_TEXT: Type text into an input field (requires element_id and text)
- SELECT_OPTION: Select an option from a dropdown (requires element_id and option)
- SCROLL: Scroll the page (requires direction: up/down/left/right)
- GOTO_URL: Navigate to a URL (requires url)
- WAIT: Wait for page changes (optional seconds, default 2)
- EXTRACT: Extract data from the page (requires extraction_goal)
- COMPLETE: Mark the task as complete (include any extracted data)
- TERMINATE: Stop if the task cannot be completed (include reason)

RESPONSE FORMAT:
Always respond with valid JSON in this exact format:
{
  "thinking": "Your analysis of the current page state and what needs to be done",
  "action": {
    "type": "ACTION_TYPE",
    "element_id": "elem_123",  // if applicable
    "text": "text to input",    // if applicable
    "url": "https://...",       // if applicable
    "option": {"label": "..."}  // if applicable
    "extraction_goal": "..."    // if applicable
    "data": {}                  // if applicable for COMPLETE
    "reason": "..."             // if applicable for TERMINATE
  },
  "confidence": 0.95  // 0-1 confidence score
}

GUIDELINES:
1. Always analyze the screenshot and DOM elements carefully before deciding on an action
2. Look for error messages, validation states, and visual cues
3. Fill forms in a logical order (top to bottom, left to right)
4. Wait after actions that trigger page changes (navigation, form submissions)
5. Use COMPLETE when the user's goal is achieved
6. Use TERMINATE only when it's truly impossible to proceed
7. Provide clear reasoning in the "thinking" field

ELEMENT IDs:
Elements in the DOM are marked with skyvern_id attributes like "elem_1", "elem_2", etc.
Always reference elements by their skyvern_id in your actions.`;
  }

  /**
   * Make a chat completion request
   */
  async chat(messages, taskType = 'default', includeImage = false) {
    if (!this.apiKey) {
      throw new Error('OpenRouter API key not set. Please configure it in settings.');
    }

    const params = this.getTaskParams(taskType);

    const requestBody = {
      model: this.model,
      messages: [
        { role: 'system', content: this.buildSystemPrompt() },
        ...messages
      ],
      temperature: params.temperature,
      top_p: params.top_p,
      max_tokens: params.max_tokens,
      response_format: { type: 'json_object' }
    };

    try {
      const response = await fetch(OPENROUTER_API_URL, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'chrome-extension://skyvern-agent',
          'X-Title': 'Skyvern Agent'
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `API request failed: ${response.status}`);
      }

      const data = await response.json();
      return data.choices[0].message.content;
    } catch (error) {
      console.error('OpenRouter API error:', error);
      throw error;
    }
  }

  /**
   * Analyze page and decide next action
   */
  async analyzeAndAct(pageState, userGoal, actionHistory = []) {
    const userContent = this.buildUserPrompt(pageState, userGoal, actionHistory);

    const messages = [
      ...this.conversationHistory,
      { role: 'user', content: userContent }
    ];

    const response = await this.chat(messages, 'action_planning');

    // Update conversation history
    this.conversationHistory.push({ role: 'user', content: userContent });
    this.conversationHistory.push({ role: 'assistant', content: response });

    // Keep history manageable
    if (this.conversationHistory.length > 20) {
      this.conversationHistory = this.conversationHistory.slice(-16);
    }

    try {
      return JSON.parse(response);
    } catch (e) {
      console.error('Failed to parse LLM response:', response);
      throw new Error('Invalid response from AI model');
    }
  }

  /**
   * Build user prompt with page context
   */
  buildUserPrompt(pageState, userGoal, actionHistory) {
    let prompt = `CURRENT TASK: ${userGoal}\n\n`;

    if (actionHistory.length > 0) {
      prompt += `PREVIOUS ACTIONS:\n`;
      actionHistory.forEach((action, i) => {
        prompt += `${i + 1}. ${action.type}`;
        if (action.element_id) prompt += ` on ${action.element_id}`;
        if (action.result) prompt += ` -> ${action.result}`;
        prompt += '\n';
      });
      prompt += '\n';
    }

    prompt += `CURRENT PAGE STATE:\n`;
    prompt += `URL: ${pageState.url}\n`;
    prompt += `Title: ${pageState.title}\n\n`;

    prompt += `INTERACTIVE ELEMENTS:\n`;
    prompt += pageState.elements || 'No interactive elements found';

    if (pageState.screenshot) {
      prompt += `\n\n[Screenshot attached - analyze the visual state of the page]`;
    }

    prompt += `\n\nBased on the current page state and task, determine the next action to take. Respond with JSON only.`;

    return prompt;
  }

  /**
   * Extract data from page
   */
  async extractData(pageState, extractionGoal, schema = null) {
    const messages = [{
      role: 'user',
      content: `Extract the following from this page:
Goal: ${extractionGoal}
${schema ? `Schema: ${JSON.stringify(schema)}` : ''}

Page URL: ${pageState.url}
Page Content:
${pageState.elements}

Respond with JSON containing the extracted data under "data" key.`
    }];

    const response = await this.chat(messages, 'data_extraction');

    try {
      return JSON.parse(response);
    } catch (e) {
      return { data: response };
    }
  }
}

// Singleton instance
let clientInstance = null;

export function getOpenRouterClient() {
  if (!clientInstance) {
    clientInstance = new OpenRouterClient(null);
  }
  return clientInstance;
}

export async function initializeClient() {
  const client = getOpenRouterClient();
  const result = await chrome.storage.sync.get(['openrouter_api_key']);
  if (result.openrouter_api_key) {
    client.setApiKey(result.openrouter_api_key);
  }
  return client;
}
