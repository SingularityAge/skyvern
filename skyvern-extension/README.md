# Skyvern Agent - Chrome Extension

An AI-powered browser automation agent that runs entirely in your browser. Uses OpenRouter's auto model selection to intelligently navigate websites, fill forms, click buttons, and extract data.

## Features

- **Intelligent Page Analysis**: Automatically identifies interactive elements on any webpage
- **Natural Language Commands**: Simply describe what you want to do
- **Visual Feedback**: See exactly what the agent is doing with highlighted elements
- **Form Filling**: Automatically fills complex forms based on your instructions
- **Data Extraction**: Extract structured data from any webpage
- **Claude-inspired UI**: Clean, elegant sidebar interface

## Installation

### From Source

1. Clone or download this extension folder
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode" in the top right
4. Click "Load unpacked" and select the `skyvern-extension` folder
5. The Skyvern icon will appear in your toolbar

### Generate Better Icons (Optional)

The extension includes basic placeholder icons. For better quality icons:

1. Open `icons/generate-icons.html` in a browser
2. Click "Download All" to get properly rendered icons
3. Replace the PNG files in the `icons/` folder

## Configuration

1. Click the Skyvern icon in your toolbar to open the side panel
2. Click the settings gear icon
3. Enter your OpenRouter API key (get one at [openrouter.ai/keys](https://openrouter.ai/keys))
4. Click Save

## Usage

1. Navigate to any webpage
2. Open the Skyvern side panel
3. Type a command like:
   - "Fill out this contact form with name John Doe, email john@example.com"
   - "Click the login button and enter username admin"
   - "Extract all product names and prices from this page"
   - "Navigate to the checkout page and select express shipping"
4. Watch as the agent analyzes the page and executes actions

## Supported Actions

| Action | Description |
|--------|-------------|
| CLICK | Click on buttons, links, or any interactive element |
| INPUT_TEXT | Type text into input fields |
| SELECT_OPTION | Choose from dropdown menus |
| SCROLL | Scroll the page in any direction |
| GOTO_URL | Navigate to a different URL |
| WAIT | Pause for dynamic content to load |
| EXTRACT | Extract structured data from the page |
| COMPLETE | Mark task as successfully completed |
| TERMINATE | Stop if task cannot be completed |

## How It Works

1. **DOM Scanning**: The content script scans the page for interactive elements
2. **Element Identification**: Each element is assigned a unique ID (e.g., `elem_1`)
3. **LLM Analysis**: OpenRouter's auto model analyzes the page state and user goal
4. **Action Planning**: The AI decides the next best action to take
5. **Execution**: Actions are executed via browser automation
6. **Verification**: The page is re-scanned to verify results

## Architecture

```
skyvern-extension/
├── manifest.json          # Chrome extension manifest
├── background/
│   └── service-worker.js  # Coordinates LLM calls and state
├── content/
│   ├── content.js         # DOM scraping and action execution
│   └── content.css        # Visual feedback styles
├── sidepanel/
│   ├── index.html         # Main sidebar UI
│   ├── sidepanel.js       # UI logic
│   └── sidepanel.css      # Claude-inspired styling
├── popup/
│   └── settings.html      # Settings page
├── utils/
│   ├── openrouter.js      # OpenRouter API client
│   └── actions.js         # Action type definitions
└── icons/                 # Extension icons
```

## OpenRouter Configuration

The extension uses intelligent parameter tuning based on the task:

| Task Type | Temperature | Top P | Use Case |
|-----------|-------------|-------|----------|
| Action Planning | 0.1 | 0.9 | Precise action decisions |
| Form Filling | 0.05 | 0.85 | Very deterministic |
| Data Extraction | 0.3 | 0.95 | Balanced extraction |
| Navigation | 0.2 | 0.9 | General decisions |

## Privacy & Security

- **Local Processing**: All DOM analysis happens locally in your browser
- **API Key Storage**: Your OpenRouter key is stored securely in Chrome's sync storage
- **No Data Collection**: No browsing data is sent anywhere except to OpenRouter for AI processing
- **Open Source**: Full source code is available for review

## Troubleshooting

### "API key not configured"
- Open settings and enter your OpenRouter API key
- Get a key at [openrouter.ai/keys](https://openrouter.ai/keys)

### "Element not found"
- The page may have changed after scanning
- Try scrolling to make the element visible
- Retry the action

### "Maximum steps reached"
- The task was too complex or got stuck in a loop
- Try breaking down the task into smaller steps
- Check if the target element is actually interactive

### Content Security Policy errors
- Some websites block content scripts
- The extension may not work on highly restricted sites

## Contributing

Based on the Skyvern browser automation framework. Contributions welcome!

## License

MIT License - See LICENSE file for details.
