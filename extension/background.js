// ChatGPT Bulk Cleaner - background script
// Works as a service worker (Chrome, Edge, Brave) and as an event page (Firefox).
const api = globalThis.browser || globalThis.chrome;
const WELCOME_URL = "https://bulkchatcleaner.blogspot.com/";

// Open the welcome page once, right after the extension is installed.
api.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    api.tabs.create({ url: WELCOME_URL });
  }
});

// Clicking the toolbar icon opens the guide / welcome page again.
api.action.onClicked.addListener(() => {
  api.tabs.create({ url: WELCOME_URL });
});
