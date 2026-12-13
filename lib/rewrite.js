import { isAuthorizeUrl, planRewrite } from "./core.js";
import { loadPrefs, loadSnapshot, saveSnapshot } from "./storage.js";

// In-flight guard: Chrome often fires both a `url` and a `loading` event for one navigation.
const pending = new Map();

export function forgetTab(tabId) {
  pending.delete(tabId);
}

/**
 * Rewrites a tab's OAuth URL if it requests scopes the user has blocked.
 * Returns true when it navigated the tab.
 */
export async function rewriteTab(tabId, url) {
  if (typeof tabId !== "number" || !isAuthorizeUrl(url)) return false;
  if (pending.get(tabId) === url) return false;

  pending.set(tabId, url);
  try {
    const [prefs, previous] = await Promise.all([loadPrefs(), loadSnapshot(tabId)]);
    const plan = planRewrite({
      url,
      disabled: prefs.disabled,
      paused: prefs.paused,
      previous
    });

    // Only write when something changed; avoids a storage write on every event.
    if (JSON.stringify(previous) !== JSON.stringify(plan.snapshot)) {
      await saveSnapshot(tabId, plan.snapshot);
    }
    setBadge(tabId, plan.removed.length);

    if (!plan.target) return false;
    await chrome.tabs.update(tabId, { url: plan.target });
    return true;
  } finally {
    if (pending.get(tabId) === url) pending.delete(tabId);
  }
}

function setBadge(tabId, count) {
  chrome.action.setBadgeBackgroundColor({ tabId, color: "#5865f2" }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text: count ? String(count) : "" }).catch(() => {});
}
