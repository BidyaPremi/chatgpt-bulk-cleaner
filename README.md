# ChatGPT Bulk Cleaner (v1.2.0)

Bulk-manage ChatGPT conversations and automate Library file cleanup directly from the ChatGPT website (`chatgpt.com` / `chat.openai.com`).

![ChatGPT Bulk Cleaner](assets/01-load-all-chats-1280x800.png)

## Features

- **Bulk delete ChatGPT chats**: Load your active conversations in batches of 100, select all or pick individual chats, and run bulk deletion with live progress feedback.
- **Automated Library cleanup**: Open the ChatGPT Library `All` tab and run round-by-round file selection and deletion, with a **Stop** control.
- **Smart retries & session handling**: Automatically refreshes expired session tokens on HTTP 401 and backs off on HTTP 429/5xx rate limits.
- **Dark & light mode**: Adapts automatically to your system color preference.
- **Private by design**: No analytics, no tracking, no remote code, and no developer-operated backend. Everything runs locally in your browser against ChatGPT's own endpoints.

## Installation (Manual / Unpacked)

### Chrome, Edge, Brave, Arc, Opera
1. Download [`chatgpt-bulk-cleaner-chrome-edge-brave.zip`](releases/chatgpt-bulk-cleaner-chrome-edge-brave.zip) (or clone this repository).
2. Extract the ZIP file (or use the `extension/` folder from this repo).
3. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the extracted folder (containing `manifest.json`).

### Firefox
1. Download [`chatgpt-bulk-cleaner-firefox.zip`](releases/chatgpt-bulk-cleaner-firefox.zip).
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on...** and select the downloaded ZIP (or `firefox/manifest.json`).

## How to Use

1. Open [chatgpt.com](https://chatgpt.com/) and sign in to your account.
2. Click the **Bulk Cleaner** floating button in the bottom-right corner.
3. **Chats tab**: Click **Load all chats**, review the list, select the conversations you want to remove, and confirm deletion.
4. **Library tab**: Navigate to ChatGPT Library and select the **All** tab before using the Library cleanup controls.

## Important Notes

- Review your selections carefully before confirming deletion. Chat deletion uses a `DELETE` request and may fall back to hiding a conversation (`PATCH { is_visible: false }`) if the primary request fails.
- Deleted Library files may remain in ChatGPT's Trash for up to 30 days according to ChatGPT's retention behavior.
- This extension interacts with ChatGPT's website interface and backend endpoints; future ChatGPT updates may affect compatibility.
- *ChatGPT* and *OpenAI* are trademarks of OpenAI. This is an independent third-party extension and is not affiliated with, endorsed by, or sponsored by OpenAI.

## Privacy & Support

- **Privacy Policy**: [privacy-policy.html](privacy-policy.html)
- **Guide & Website**: https://bulkchatcleaner.blogspot.com/
- **Support**: facebarilla@gmail.com
