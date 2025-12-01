/**
 * Skyvern Agent Side Panel UI
 */

// DOM Elements
const welcomeState = document.getElementById('welcomeState');
const apiKeyWarning = document.getElementById('apiKeyWarning');
const messages = document.getElementById('messages');
const runningState = document.getElementById('runningState');
const statusText = document.getElementById('statusText');
const taskInput = document.getElementById('taskInput');
const sendBtn = document.getElementById('sendBtn');
const stopBtn = document.getElementById('stopBtn');
const settingsBtn = document.getElementById('settingsBtn');
const openSettingsBtn = document.getElementById('openSettingsBtn');
const settingsModal = document.getElementById('settingsModal');
const modalOverlay = document.getElementById('modalOverlay');
const closeModal = document.getElementById('closeModal');
const cancelSettings = document.getElementById('cancelSettings');
const saveSettings = document.getElementById('saveSettings');
const apiKeyInput = document.getElementById('apiKeyInput');

// State
let isRunning = false;
let hasApiKey = false;

// Initialize
async function init() {
  // Check for API key
  const response = await chrome.runtime.sendMessage({ type: 'CHECK_API_KEY' });
  hasApiKey = response.hasApiKey;

  if (!hasApiKey) {
    welcomeState.style.display = 'none';
    apiKeyWarning.style.display = 'flex';
  }

  // Load saved API key for display
  const result = await chrome.storage.sync.get(['openrouter_api_key']);
  if (result.openrouter_api_key) {
    apiKeyInput.value = result.openrouter_api_key;
  }

  // Get current state
  const state = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
  if (state.isRunning) {
    setRunningState(true);
  }
}

// Set running state
function setRunningState(running) {
  isRunning = running;

  if (running) {
    welcomeState.style.display = 'none';
    apiKeyWarning.style.display = 'none';
    runningState.style.display = 'flex';
    stopBtn.style.display = 'flex';
    sendBtn.disabled = true;
    taskInput.disabled = true;
  } else {
    runningState.style.display = 'none';
    stopBtn.style.display = 'none';
    sendBtn.disabled = false;
    taskInput.disabled = false;
  }
}

// Add message to chat
function addMessage(type, content, extra = {}) {
  welcomeState.style.display = 'none';
  apiKeyWarning.style.display = 'none';

  const messageEl = document.createElement('div');
  messageEl.className = `message message-${type}`;

  const labelEl = document.createElement('div');
  labelEl.className = 'message-label';
  labelEl.textContent = type === 'user' ? 'You' : 'Skyvern';

  const contentEl = document.createElement('div');
  contentEl.className = 'message-content';
  contentEl.textContent = content;

  messageEl.appendChild(labelEl);
  messageEl.appendChild(contentEl);

  // Add thinking card if present
  if (extra.thinking) {
    const thinkingCard = document.createElement('div');
    thinkingCard.className = 'thinking-card';
    thinkingCard.innerHTML = `
      <div class="thinking-label">Thinking</div>
      <div class="thinking-text">${escapeHtml(extra.thinking)}</div>
    `;
    messageEl.appendChild(thinkingCard);
  }

  // Add action card if present
  if (extra.action) {
    const actionCard = createActionCard(extra.action, extra.result);
    messageEl.appendChild(actionCard);
  }

  // Add completion card if present
  if (extra.completed !== undefined) {
    const completionCard = createCompletionCard(extra.completed, extra.data, extra.reason);
    messageEl.appendChild(completionCard);
  }

  messages.appendChild(messageEl);
  messages.scrollTop = messages.scrollHeight;
}

// Create action card
function createActionCard(action, result) {
  const card = document.createElement('div');
  card.className = 'action-card';

  const description = formatActionDescription(action);

  card.innerHTML = `
    <div class="action-header">
      <div class="action-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      </div>
      <span class="action-type">${action.type}</span>
    </div>
    <div class="action-description">${escapeHtml(description)}</div>
    ${result ? `
      <div class="action-result ${result.success ? 'success' : 'error'}">
        ${result.success ?
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
          <span>Success</span>` :
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <path d="M15 9l-6 6M9 9l6 6"/>
          </svg>
          <span>${result.error || 'Failed'}</span>`
        }
      </div>
    ` : ''}
  `;

  return card;
}

// Create completion card
function createCompletionCard(success, data, reason) {
  const card = document.createElement('div');
  card.className = `completion-card ${success ? '' : 'error'}`;

  card.innerHTML = `
    <div class="completion-header">
      <div class="completion-icon">
        ${success ?
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 6L9 17l-5-5"/>
          </svg>` :
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>`
        }
      </div>
      <span class="completion-title">${success ? 'Task Completed' : 'Task Failed'}</span>
    </div>
    ${data ? `<div class="completion-data">${escapeHtml(JSON.stringify(data, null, 2))}</div>` : ''}
    ${reason ? `<div class="completion-data">${escapeHtml(reason)}</div>` : ''}
  `;

  return card;
}

// Format action description
function formatActionDescription(action) {
  switch (action.type) {
    case 'CLICK':
      return `Click on element ${action.element_id}`;
    case 'INPUT_TEXT':
      const text = action.text.length > 50 ? action.text.substring(0, 50) + '...' : action.text;
      return `Type "${text}" into ${action.element_id}`;
    case 'SELECT_OPTION':
      const option = action.option.label || action.option.value || action.option.index;
      return `Select "${option}" from ${action.element_id}`;
    case 'SCROLL':
      return `Scroll ${action.direction || 'down'}`;
    case 'GOTO_URL':
      return `Navigate to ${action.url}`;
    case 'WAIT':
      return `Wait ${action.seconds || 2} seconds`;
    case 'EXTRACT':
      return `Extract: ${action.extraction_goal}`;
    default:
      return action.type;
  }
}

// Escape HTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Update status
function updateStatus(status, message) {
  statusText.textContent = message || status;
}

// Send task
async function sendTask() {
  const goal = taskInput.value.trim();
  if (!goal) return;

  if (!hasApiKey) {
    openSettingsModal();
    return;
  }

  addMessage('user', goal);
  taskInput.value = '';
  taskInput.style.height = 'auto';

  setRunningState(true);
  updateStatus('starting', 'Starting...');

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'START_AGENT',
      goal: goal
    });

    if (!response.success) {
      addMessage('assistant', response.error || 'Failed to start agent');
      setRunningState(false);
    }
  } catch (error) {
    addMessage('assistant', error.message || 'Failed to start agent');
    setRunningState(false);
  }
}

// Stop agent
async function stopAgent() {
  await chrome.runtime.sendMessage({ type: 'STOP_AGENT' });
  setRunningState(false);
  addMessage('assistant', 'Task stopped by user');
}

// Settings modal
function openSettingsModal() {
  settingsModal.classList.add('active');
}

function closeSettingsModal() {
  settingsModal.classList.remove('active');
}

async function saveApiKey() {
  const apiKey = apiKeyInput.value.trim();

  if (!apiKey) {
    alert('Please enter an API key');
    return;
  }

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'SAVE_API_KEY',
      apiKey: apiKey
    });

    if (response.success) {
      hasApiKey = true;
      closeSettingsModal();

      // Update UI
      apiKeyWarning.style.display = 'none';
      if (messages.children.length === 0) {
        welcomeState.style.display = 'flex';
      }
    }
  } catch (error) {
    alert('Failed to save API key: ' + error.message);
  }
}

// Auto-resize textarea
function autoResize(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
}

// Event Listeners
sendBtn.addEventListener('click', sendTask);
stopBtn.addEventListener('click', stopAgent);

taskInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendTask();
  }
});

taskInput.addEventListener('input', () => {
  autoResize(taskInput);
});

settingsBtn.addEventListener('click', openSettingsModal);
openSettingsBtn.addEventListener('click', openSettingsModal);
modalOverlay.addEventListener('click', closeSettingsModal);
closeModal.addEventListener('click', closeSettingsModal);
cancelSettings.addEventListener('click', closeSettingsModal);
saveSettings.addEventListener('click', saveApiKey);

// Listen for messages from background
chrome.runtime.onMessage.addListener((message) => {
  switch (message.type) {
    case 'AGENT_STARTED':
      updateStatus('running', 'Task started');
      break;

    case 'STATUS_UPDATE':
      updateStatus(message.status, message.message);
      break;

    case 'ACTION_PLANNED':
      runningState.style.display = 'none';
      addMessage('assistant', message.thinking || 'Executing action...', {
        thinking: message.thinking,
        action: message.action
      });
      runningState.style.display = 'flex';
      updateStatus('executing', `Executing: ${message.action.type}`);
      break;

    case 'ACTION_EXECUTED':
      // Update the last message with result
      const lastMessage = messages.lastElementChild;
      if (lastMessage) {
        const actionCard = lastMessage.querySelector('.action-card');
        if (actionCard && !actionCard.querySelector('.action-result')) {
          const resultHtml = message.result.success ?
            `<div class="action-result success">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
              <span>Success</span>
            </div>` :
            `<div class="action-result error">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <path d="M15 9l-6 6M9 9l6 6"/>
              </svg>
              <span>${message.result.error || 'Failed'}</span>
            </div>`;
          actionCard.insertAdjacentHTML('beforeend', resultHtml);
        }
      }
      break;

    case 'AGENT_COMPLETED':
      setRunningState(false);
      addMessage('assistant', message.success ? 'Task completed successfully!' : 'Task could not be completed.', {
        completed: message.success,
        data: message.data,
        reason: message.reason
      });
      break;

    case 'AGENT_STOPPED':
      setRunningState(false);
      break;

    case 'AGENT_ERROR':
      setRunningState(false);
      addMessage('assistant', `Error: ${message.error}`, {
        completed: false,
        reason: message.error
      });
      break;
  }
});

// Initialize on load
init();
