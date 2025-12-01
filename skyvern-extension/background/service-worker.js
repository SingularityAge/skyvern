/**
 * Skyvern Agent Background Service Worker
 * Coordinates between UI, content scripts, and OpenRouter API
 */

// Import libraries (note: service workers use importScripts for non-module scripts)
// For module support, we'll inline the necessary code

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

// Task-specific parameter presets
const TASK_PRESETS = {
  action_planning: { temperature: 0.1, top_p: 0.9, max_tokens: 4096 },
  data_extraction: { temperature: 0.3, top_p: 0.95, max_tokens: 8192 },
  form_filling: { temperature: 0.05, top_p: 0.85, max_tokens: 2048 },
  navigation: { temperature: 0.2, top_p: 0.9, max_tokens: 4096 },
  default: { temperature: 0.2, top_p: 0.9, max_tokens: 4096 }
};

// State management
let agentState = {
  isRunning: false,
  currentTask: null,
  actionHistory: [],
  stepCount: 0,
  maxSteps: 50,
  apiKey: null,
  conversationHistory: []
};

// Initialize on install
chrome.runtime.onInstalled.addListener(async () => {
  console.log('Skyvern Agent installed');

  // Enable side panel
  await chrome.sidePanel.setOptions({
    enabled: true
  });

  // Load API key
  const result = await chrome.storage.sync.get(['openrouter_api_key']);
  if (result.openrouter_api_key) {
    agentState.apiKey = result.openrouter_api_key;
  }
});

// Handle extension icon click - open side panel
chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ tabId: tab.id });
});

// Listen for storage changes (API key updates)
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync' && changes.openrouter_api_key) {
    agentState.apiKey = changes.openrouter_api_key.newValue;
    console.log('API key updated');
  }
});

// Build system prompt
function buildSystemPrompt() {
  return `You are Skyvern, an AI browser automation agent. You help users navigate websites and complete tasks by analyzing the current page state and deciding on actions to take.

CAPABILITIES:
You can perform these actions on web pages:
- CLICK: Click on an element (requires element_id)
- INPUT_TEXT: Type text into an input field (requires element_id and text)
- SELECT_OPTION: Select an option from a dropdown (requires element_id and option)
- SCROLL: Scroll the page (requires direction: up/down/left/right, and optionally amount)
- GOTO_URL: Navigate to a URL (requires url)
- WAIT: Wait for page changes (optional seconds, default 2)
- EXTRACT: Extract data from the page (requires extraction_goal)
- COMPLETE: Mark the task as complete (include any extracted data in "data" field)
- TERMINATE: Stop if the task cannot be completed (include reason)

RESPONSE FORMAT:
Always respond with valid JSON in this exact format:
{
  "thinking": "Your analysis of the current page state and what needs to be done",
  "action": {
    "type": "ACTION_TYPE",
    "element_id": "elem_123",
    "text": "text to input",
    "url": "https://...",
    "option": {"label": "..."},
    "extraction_goal": "...",
    "data": {},
    "reason": "..."
  },
  "confidence": 0.95
}

GUIDELINES:
1. Always analyze the DOM elements carefully before deciding on an action
2. Look for error messages, validation states, and visual cues in element text/attributes
3. Fill forms in a logical order (top to bottom, left to right)
4. Wait after actions that trigger page changes (navigation, form submissions)
5. Use COMPLETE when the user's goal is achieved
6. Use TERMINATE only when it's truly impossible to proceed
7. Provide clear reasoning in the "thinking" field
8. Be precise with element_id - use the exact skyvern_id from the DOM

ELEMENT IDs:
Elements in the DOM are marked with skyvern_id attributes like "elem_1", "elem_2", etc.
Always reference elements by their skyvern_id in your actions.`;
}

// Make API call to OpenRouter
async function callOpenRouter(messages, taskType = 'default') {
  if (!agentState.apiKey) {
    throw new Error('OpenRouter API key not configured. Please set it in the extension settings.');
  }

  const params = TASK_PRESETS[taskType] || TASK_PRESETS.default;

  const requestBody = {
    model: 'openrouter/auto',
    messages: [
      { role: 'system', content: buildSystemPrompt() },
      ...messages
    ],
    temperature: params.temperature,
    top_p: params.top_p,
    max_tokens: params.max_tokens,
    response_format: { type: 'json_object' }
  };

  const response = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${agentState.apiKey}`,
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
}

// Build user prompt with page context
function buildUserPrompt(pageState, userGoal, actionHistory) {
  let prompt = `CURRENT TASK: ${userGoal}\n\n`;

  if (actionHistory.length > 0) {
    prompt += `PREVIOUS ACTIONS:\n`;
    actionHistory.slice(-10).forEach((action, i) => {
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

  prompt += `INTERACTIVE ELEMENTS (format: [skyvern_id] tag: text/attributes):\n`;
  prompt += pageState.elements || 'No interactive elements found';

  prompt += `\n\nBased on the current page state and task, determine the next action to take. Respond with JSON only.`;

  return prompt;
}

// Analyze page and get next action
async function analyzeAndAct(pageState, userGoal) {
  const userContent = buildUserPrompt(pageState, userGoal, agentState.actionHistory);

  const messages = [
    ...agentState.conversationHistory.slice(-16),
    { role: 'user', content: userContent }
  ];

  const response = await callOpenRouter(messages, 'action_planning');

  // Update conversation history
  agentState.conversationHistory.push({ role: 'user', content: userContent });
  agentState.conversationHistory.push({ role: 'assistant', content: response });

  try {
    return JSON.parse(response);
  } catch (e) {
    console.error('Failed to parse LLM response:', response);
    throw new Error('Invalid response from AI model');
  }
}

// Execute a single step
async function executeStep(tabId, goal) {
  // Get page state from content script
  const pageState = await chrome.tabs.sendMessage(tabId, { type: 'GET_PAGE_STATE' });

  // Send thinking status
  broadcastToSidePanel({
    type: 'STATUS_UPDATE',
    status: 'thinking',
    message: 'Analyzing page...'
  });

  // Get action from LLM
  const response = await analyzeAndAct(pageState, goal);

  // Send action to side panel
  broadcastToSidePanel({
    type: 'ACTION_PLANNED',
    thinking: response.thinking,
    action: response.action,
    confidence: response.confidence
  });

  // Check for terminal actions
  if (response.action.type === 'COMPLETE') {
    return { done: true, success: true, data: response.action.data };
  }

  if (response.action.type === 'TERMINATE') {
    return { done: true, success: false, reason: response.action.reason };
  }

  // Execute action via content script
  broadcastToSidePanel({
    type: 'STATUS_UPDATE',
    status: 'executing',
    message: `Executing: ${response.action.type}`
  });

  let result;

  if (response.action.type === 'GOTO_URL') {
    // Handle navigation in background
    await chrome.tabs.update(tabId, { url: response.action.url });
    // Wait for page load
    await new Promise(resolve => {
      const listener = (updatedTabId, changeInfo) => {
        if (updatedTabId === tabId && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
    });
    // Re-inject content script
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/content.js']
    });
    result = { success: true };
  } else if (response.action.type === 'WAIT') {
    await new Promise(resolve => setTimeout(resolve, (response.action.seconds || 2) * 1000));
    result = { success: true };
  } else {
    // Execute via content script
    result = await chrome.tabs.sendMessage(tabId, {
      type: 'EXECUTE_ACTION',
      action: response.action
    });
  }

  // Record action in history
  agentState.actionHistory.push({
    ...response.action,
    result: result.success ? 'success' : result.error,
    step: agentState.stepCount
  });

  agentState.stepCount++;

  // Send result to side panel
  broadcastToSidePanel({
    type: 'ACTION_EXECUTED',
    action: response.action,
    result: result
  });

  return { done: false, result };
}

// Run the agent loop
async function runAgent(tabId, goal) {
  agentState.isRunning = true;
  agentState.currentTask = goal;
  agentState.actionHistory = [];
  agentState.stepCount = 0;
  agentState.conversationHistory = [];

  broadcastToSidePanel({
    type: 'AGENT_STARTED',
    goal: goal
  });

  try {
    while (agentState.isRunning && agentState.stepCount < agentState.maxSteps) {
      const stepResult = await executeStep(tabId, goal);

      if (stepResult.done) {
        agentState.isRunning = false;
        broadcastToSidePanel({
          type: 'AGENT_COMPLETED',
          success: stepResult.success,
          data: stepResult.data,
          reason: stepResult.reason
        });
        return;
      }

      // Small delay between steps
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    if (agentState.stepCount >= agentState.maxSteps) {
      broadcastToSidePanel({
        type: 'AGENT_COMPLETED',
        success: false,
        reason: 'Maximum steps reached'
      });
    }
  } catch (error) {
    console.error('Agent error:', error);
    agentState.isRunning = false;
    broadcastToSidePanel({
      type: 'AGENT_ERROR',
      error: error.message
    });
  }
}

// Stop the agent
function stopAgent() {
  agentState.isRunning = false;
  broadcastToSidePanel({
    type: 'AGENT_STOPPED'
  });
}

// Broadcast message to side panel
function broadcastToSidePanel(message) {
  chrome.runtime.sendMessage(message).catch(() => {
    // Side panel might not be open
  });
}

// Handle messages from side panel and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case 'START_AGENT': {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab) {
            // Ensure content script is injected
            try {
              await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['content/content.js']
              });
            } catch (e) {
              // Script might already be injected
            }
            runAgent(tab.id, message.goal);
            sendResponse({ success: true });
          } else {
            sendResponse({ success: false, error: 'No active tab' });
          }
          break;
        }

        case 'STOP_AGENT': {
          stopAgent();
          sendResponse({ success: true });
          break;
        }

        case 'GET_STATE': {
          sendResponse({
            isRunning: agentState.isRunning,
            currentTask: agentState.currentTask,
            stepCount: agentState.stepCount,
            hasApiKey: !!agentState.apiKey
          });
          break;
        }

        case 'CHECK_API_KEY': {
          const result = await chrome.storage.sync.get(['openrouter_api_key']);
          sendResponse({ hasApiKey: !!result.openrouter_api_key });
          break;
        }

        case 'SAVE_API_KEY': {
          await chrome.storage.sync.set({ openrouter_api_key: message.apiKey });
          agentState.apiKey = message.apiKey;
          sendResponse({ success: true });
          break;
        }

        default:
          sendResponse({ error: 'Unknown message type' });
      }
    } catch (error) {
      console.error('Message handler error:', error);
      sendResponse({ error: error.message });
    }
  })();

  return true; // Keep channel open for async response
});

console.log('Skyvern Agent service worker loaded');
