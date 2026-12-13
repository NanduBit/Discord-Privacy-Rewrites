import { TAB_URL_FILTER } from "./lib/core.js";
import { forgetTab, rewriteTab } from "./lib/rewrite.js";
import { clearSnapshot, migrateLegacySettings } from "./lib/storage.js";

chrome.runtime.onInstalled.addListener(() => {
  migrateLegacySettings().catch(console.error);
});

// Filtered listener: the service worker is only woken for Discord authorize tabs,
// and only for the two events that can carry a new URL.
chrome.tabs.onUpdated.addListener(
  (tabId, changeInfo, tab) => {
    const url = changeInfo.url ?? (changeInfo.status === "loading" ? tab.url : undefined);
    if (url) rewriteTab(tabId, url).catch(console.error);
  },
  { urls: TAB_URL_FILTER, properties: ["url", "status"] }
);

chrome.tabs.onRemoved.addListener((tabId) => {
  forgetTab(tabId);
  clearSnapshot(tabId).catch(console.error);
});
