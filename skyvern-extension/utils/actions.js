/**
 * Action Types and Execution Logic
 * Based on Skyvern's action system
 */

export const ActionType = {
  CLICK: 'CLICK',
  INPUT_TEXT: 'INPUT_TEXT',
  SELECT_OPTION: 'SELECT_OPTION',
  SCROLL: 'SCROLL',
  GOTO_URL: 'GOTO_URL',
  WAIT: 'WAIT',
  EXTRACT: 'EXTRACT',
  COMPLETE: 'COMPLETE',
  TERMINATE: 'TERMINATE',
  HOVER: 'HOVER',
  PRESS_KEY: 'PRESS_KEY'
};

/**
 * Validate an action object
 */
export function validateAction(action) {
  if (!action || !action.type) {
    return { valid: false, error: 'Action must have a type' };
  }

  switch (action.type) {
    case ActionType.CLICK:
    case ActionType.HOVER:
      if (!action.element_id) {
        return { valid: false, error: `${action.type} requires element_id` };
      }
      break;

    case ActionType.INPUT_TEXT:
      if (!action.element_id) {
        return { valid: false, error: 'INPUT_TEXT requires element_id' };
      }
      if (action.text === undefined || action.text === null) {
        return { valid: false, error: 'INPUT_TEXT requires text' };
      }
      break;

    case ActionType.SELECT_OPTION:
      if (!action.element_id) {
        return { valid: false, error: 'SELECT_OPTION requires element_id' };
      }
      if (!action.option) {
        return { valid: false, error: 'SELECT_OPTION requires option' };
      }
      break;

    case ActionType.GOTO_URL:
      if (!action.url) {
        return { valid: false, error: 'GOTO_URL requires url' };
      }
      try {
        new URL(action.url);
      } catch (e) {
        return { valid: false, error: 'GOTO_URL requires a valid URL' };
      }
      break;

    case ActionType.SCROLL:
      // Direction is optional, defaults to down
      break;

    case ActionType.WAIT:
      // Seconds is optional
      break;

    case ActionType.EXTRACT:
      if (!action.extraction_goal) {
        return { valid: false, error: 'EXTRACT requires extraction_goal' };
      }
      break;

    case ActionType.COMPLETE:
    case ActionType.TERMINATE:
      // No required fields
      break;

    case ActionType.PRESS_KEY:
      if (!action.key) {
        return { valid: false, error: 'PRESS_KEY requires key' };
      }
      break;

    default:
      return { valid: false, error: `Unknown action type: ${action.type}` };
  }

  return { valid: true };
}

/**
 * Format action for display
 */
export function formatAction(action) {
  switch (action.type) {
    case ActionType.CLICK:
      return `Click on element ${action.element_id}`;

    case ActionType.INPUT_TEXT:
      const text = action.text.length > 30
        ? action.text.substring(0, 30) + '...'
        : action.text;
      return `Type "${text}" into ${action.element_id}`;

    case ActionType.SELECT_OPTION:
      const optionLabel = action.option.label || action.option.value || action.option.index;
      return `Select "${optionLabel}" from ${action.element_id}`;

    case ActionType.SCROLL:
      return `Scroll ${action.direction || 'down'}`;

    case ActionType.GOTO_URL:
      return `Navigate to ${action.url}`;

    case ActionType.WAIT:
      return `Wait ${action.seconds || 2} seconds`;

    case ActionType.EXTRACT:
      return `Extract: ${action.extraction_goal}`;

    case ActionType.COMPLETE:
      return 'Task completed';

    case ActionType.TERMINATE:
      return `Task terminated: ${action.reason || 'Unknown reason'}`;

    case ActionType.HOVER:
      return `Hover over ${action.element_id}`;

    case ActionType.PRESS_KEY:
      return `Press ${action.key}`;

    default:
      return `Unknown action: ${action.type}`;
  }
}

/**
 * Create action result object
 */
export function createActionResult(action, success, details = {}) {
  return {
    action,
    success,
    timestamp: Date.now(),
    ...details
  };
}

/**
 * Parse LLM response into action
 */
export function parseActionResponse(response) {
  if (typeof response === 'string') {
    try {
      response = JSON.parse(response);
    } catch (e) {
      throw new Error('Invalid JSON response from AI');
    }
  }

  if (!response.action) {
    throw new Error('Response missing action field');
  }

  const validation = validateAction(response.action);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  return {
    thinking: response.thinking || '',
    action: response.action,
    confidence: response.confidence || 0.5
  };
}
