/**
 * Skyvern Agent Content Script
 * Handles DOM scraping and action execution on web pages
 */

(function() {
  'use strict';

  // Prevent multiple injections
  if (window.__skyvernAgentInjected) {
    return;
  }
  window.__skyvernAgentInjected = true;

  let elementCounter = 0;
  const elementMap = new Map();

  // Interactive element selectors
  const INTERACTIVE_SELECTORS = [
    'a[href]',
    'button',
    'input:not([type="hidden"])',
    'select',
    'textarea',
    '[role="button"]',
    '[role="link"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="switch"]',
    '[role="textbox"]',
    '[role="combobox"]',
    '[role="listbox"]',
    '[role="searchbox"]',
    '[contenteditable="true"]',
    '[onclick]',
    '[tabindex]:not([tabindex="-1"])',
    'summary',
    'details',
    'label[for]'
  ];

  // Attributes to capture
  const CAPTURE_ATTRIBUTES = [
    'id', 'class', 'name', 'type', 'value', 'placeholder',
    'href', 'src', 'alt', 'title', 'aria-label', 'aria-describedby',
    'aria-expanded', 'aria-selected', 'aria-checked', 'aria-disabled',
    'disabled', 'readonly', 'required', 'checked', 'selected',
    'role', 'data-testid', 'data-id', 'for'
  ];

  /**
   * Check if element is visible
   */
  function isVisible(element) {
    if (!element) return false;

    const style = window.getComputedStyle(element);

    if (style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0') {
      return false;
    }

    const rect = element.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) {
      return false;
    }

    // Check if element is in viewport (with some margin)
    const margin = 100;
    if (rect.bottom < -margin ||
        rect.top > window.innerHeight + margin ||
        rect.right < -margin ||
        rect.left > window.innerWidth + margin) {
      return false;
    }

    return true;
  }

  /**
   * Get visible text from element
   */
  function getVisibleText(element) {
    // For inputs, get placeholder or value
    if (element.tagName === 'INPUT') {
      return element.placeholder || element.value || '';
    }

    if (element.tagName === 'SELECT') {
      const selected = element.options[element.selectedIndex];
      return selected ? selected.text : '';
    }

    // Get direct text content (not from children)
    let text = '';
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent;
      }
    }

    text = text.trim();

    // If no direct text, try innerText but limit it
    if (!text && element.innerText) {
      text = element.innerText.substring(0, 100);
    }

    return text.trim();
  }

  /**
   * Get relevant attributes from element
   */
  function getAttributes(element) {
    const attrs = {};

    for (const attr of CAPTURE_ATTRIBUTES) {
      if (element.hasAttribute(attr)) {
        let value = element.getAttribute(attr);
        // Truncate long values
        if (value && value.length > 100) {
          value = value.substring(0, 100) + '...';
        }
        attrs[attr] = value;
      }
    }

    return attrs;
  }

  /**
   * Get select options
   */
  function getSelectOptions(element) {
    if (element.tagName !== 'SELECT') return null;

    const options = [];
    for (let i = 0; i < Math.min(element.options.length, 20); i++) {
      const opt = element.options[i];
      options.push({
        index: i,
        value: opt.value,
        text: opt.text,
        selected: opt.selected
      });
    }
    return options;
  }

  /**
   * Scan page for interactive elements
   */
  function scanInteractiveElements() {
    elementCounter = 0;
    elementMap.clear();

    // Remove old skyvern_id attributes
    document.querySelectorAll('[skyvern_id]').forEach(el => {
      el.removeAttribute('skyvern_id');
    });

    const elements = [];
    const selector = INTERACTIVE_SELECTORS.join(', ');
    const candidates = document.querySelectorAll(selector);

    for (const element of candidates) {
      if (!isVisible(element)) continue;

      // Skip elements inside SVG
      if (element.closest('svg')) continue;

      // Skip hidden inputs
      if (element.type === 'hidden') continue;

      const id = `elem_${++elementCounter}`;
      element.setAttribute('skyvern_id', id);
      elementMap.set(id, element);

      const rect = element.getBoundingClientRect();
      const attrs = getAttributes(element);
      const text = getVisibleText(element);

      elements.push({
        id,
        tag: element.tagName.toLowerCase(),
        text: text.substring(0, 200),
        attributes: attrs,
        options: getSelectOptions(element),
        rect: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        }
      });
    }

    return elements;
  }

  /**
   * Format elements for LLM prompt
   */
  function formatElementsForPrompt(elements) {
    const lines = [];

    for (const el of elements) {
      let line = `[${el.id}] <${el.tag}>`;

      // Add key attributes
      const attrParts = [];
      if (el.attributes.type) attrParts.push(`type="${el.attributes.type}"`);
      if (el.attributes.name) attrParts.push(`name="${el.attributes.name}"`);
      if (el.attributes.placeholder) attrParts.push(`placeholder="${el.attributes.placeholder}"`);
      if (el.attributes['aria-label']) attrParts.push(`aria-label="${el.attributes['aria-label']}"`);
      if (el.attributes.href) {
        const href = el.attributes.href.substring(0, 50);
        attrParts.push(`href="${href}"`);
      }
      if (el.attributes.role) attrParts.push(`role="${el.attributes.role}"`);
      if (el.attributes.disabled !== undefined) attrParts.push('disabled');
      if (el.attributes.required !== undefined) attrParts.push('required');

      if (attrParts.length > 0) {
        line += ` ${attrParts.join(' ')}`;
      }

      if (el.text) {
        line += `: "${el.text}"`;
      }

      if (el.options) {
        const optTexts = el.options.slice(0, 5).map(o => o.text).join(', ');
        line += ` [options: ${optTexts}${el.options.length > 5 ? '...' : ''}]`;
      }

      lines.push(line);
    }

    return lines.join('\n');
  }

  /**
   * Get current page state
   */
  function getPageState() {
    const elements = scanInteractiveElements();

    return {
      url: window.location.href,
      title: document.title,
      elements: formatElementsForPrompt(elements),
      elementCount: elements.length
    };
  }

  /**
   * Find element by skyvern_id
   */
  function findElement(elementId) {
    // Try from map first
    let element = elementMap.get(elementId);

    if (!element) {
      // Try querySelector
      element = document.querySelector(`[skyvern_id="${elementId}"]`);
    }

    if (!element) {
      throw new Error(`Element not found: ${elementId}`);
    }

    return element;
  }

  /**
   * Scroll element into view
   */
  function scrollIntoView(element) {
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return new Promise(resolve => setTimeout(resolve, 300));
  }

  /**
   * Highlight element temporarily
   */
  function highlightElement(element) {
    const originalOutline = element.style.outline;
    element.style.outline = '3px solid #D97706';

    setTimeout(() => {
      element.style.outline = originalOutline;
    }, 1000);
  }

  /**
   * Execute CLICK action
   */
  async function executeClick(action) {
    const element = findElement(action.element_id);

    await scrollIntoView(element);
    highlightElement(element);

    // Simulate real click
    element.focus();

    const clickEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      view: window
    });

    element.dispatchEvent(clickEvent);

    return { success: true };
  }

  /**
   * Execute INPUT_TEXT action
   */
  async function executeInputText(action) {
    const element = findElement(action.element_id);

    await scrollIntoView(element);
    highlightElement(element);

    // Focus and clear
    element.focus();

    // Clear existing value
    if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
      element.value = '';
    } else if (element.isContentEditable) {
      element.textContent = '';
    }

    // Dispatch input events for React/Vue compatibility
    element.dispatchEvent(new Event('focus', { bubbles: true }));

    // Type the text
    const text = action.text || '';

    if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
      element.value = text;
    } else if (element.isContentEditable) {
      element.textContent = text;
    }

    // Dispatch change events
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));

    return { success: true };
  }

  /**
   * Execute SELECT_OPTION action
   */
  async function executeSelectOption(action) {
    const element = findElement(action.element_id);

    if (element.tagName !== 'SELECT') {
      throw new Error('Element is not a select');
    }

    await scrollIntoView(element);
    highlightElement(element);

    element.focus();

    const option = action.option;
    let found = false;

    for (let i = 0; i < element.options.length; i++) {
      const opt = element.options[i];

      if (option.index !== undefined && i === option.index) {
        element.selectedIndex = i;
        found = true;
        break;
      }

      if (option.value !== undefined && opt.value === option.value) {
        element.selectedIndex = i;
        found = true;
        break;
      }

      if (option.label !== undefined &&
          (opt.text.toLowerCase().includes(option.label.toLowerCase()) ||
           opt.value.toLowerCase().includes(option.label.toLowerCase()))) {
        element.selectedIndex = i;
        found = true;
        break;
      }
    }

    if (!found) {
      throw new Error(`Option not found: ${JSON.stringify(option)}`);
    }

    element.dispatchEvent(new Event('change', { bubbles: true }));

    return { success: true };
  }

  /**
   * Execute SCROLL action
   */
  async function executeScroll(action) {
    const direction = action.direction || 'down';
    const amount = action.amount || 300;

    let scrollX = 0;
    let scrollY = 0;

    switch (direction) {
      case 'up':
        scrollY = -amount;
        break;
      case 'down':
        scrollY = amount;
        break;
      case 'left':
        scrollX = -amount;
        break;
      case 'right':
        scrollX = amount;
        break;
    }

    window.scrollBy({ left: scrollX, top: scrollY, behavior: 'smooth' });

    await new Promise(resolve => setTimeout(resolve, 500));

    return { success: true };
  }

  /**
   * Execute HOVER action
   */
  async function executeHover(action) {
    const element = findElement(action.element_id);

    await scrollIntoView(element);
    highlightElement(element);

    const mouseOver = new MouseEvent('mouseover', {
      bubbles: true,
      cancelable: true,
      view: window
    });

    const mouseEnter = new MouseEvent('mouseenter', {
      bubbles: true,
      cancelable: true,
      view: window
    });

    element.dispatchEvent(mouseOver);
    element.dispatchEvent(mouseEnter);

    return { success: true };
  }

  /**
   * Execute PRESS_KEY action
   */
  async function executePressKey(action) {
    const key = action.key;
    const target = action.element_id ? findElement(action.element_id) : document.activeElement;

    const keyEvent = new KeyboardEvent('keydown', {
      key: key,
      code: `Key${key.toUpperCase()}`,
      bubbles: true,
      cancelable: true
    });

    target.dispatchEvent(keyEvent);

    const keyUpEvent = new KeyboardEvent('keyup', {
      key: key,
      code: `Key${key.toUpperCase()}`,
      bubbles: true,
      cancelable: true
    });

    target.dispatchEvent(keyUpEvent);

    return { success: true };
  }

  /**
   * Execute an action
   */
  async function executeAction(action) {
    try {
      switch (action.type) {
        case 'CLICK':
          return await executeClick(action);

        case 'INPUT_TEXT':
          return await executeInputText(action);

        case 'SELECT_OPTION':
          return await executeSelectOption(action);

        case 'SCROLL':
          return await executeScroll(action);

        case 'HOVER':
          return await executeHover(action);

        case 'PRESS_KEY':
          return await executePressKey(action);

        case 'WAIT':
          await new Promise(resolve =>
            setTimeout(resolve, (action.seconds || 2) * 1000)
          );
          return { success: true };

        default:
          return { success: false, error: `Unknown action type: ${action.type}` };
      }
    } catch (error) {
      console.error('Action execution error:', error);
      return { success: false, error: error.message };
    }
  }

  // Listen for messages from background script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    (async () => {
      try {
        switch (message.type) {
          case 'GET_PAGE_STATE':
            sendResponse(getPageState());
            break;

          case 'EXECUTE_ACTION':
            const result = await executeAction(message.action);
            sendResponse(result);
            break;

          case 'PING':
            sendResponse({ pong: true });
            break;

          default:
            sendResponse({ error: 'Unknown message type' });
        }
      } catch (error) {
        console.error('Content script error:', error);
        sendResponse({ error: error.message });
      }
    })();

    return true; // Keep channel open
  });

  console.log('Skyvern Agent content script loaded');
})();
