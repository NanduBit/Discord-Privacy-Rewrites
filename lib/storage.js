// Thin wrappers around chrome.storage.
// Preferences live in ONE sync item (one read / one write per change), not one key per scope.
// Per-tab snapshots live in session storage, which is fast, never synced, and wiped on browser restart.

const PREFS_KEY = "prefs";
const DEFAULT_PREFS = { disabled: [], paused: false };
const SNAPSHOT_PREFIX = "tab:";

async function readPrefs() {
  const data = await chrome.storage.sync.get({ [PREFS_KEY]: DEFAULT_PREFS });
  const raw = data[PREFS_KEY] || {};
  return {
    disabled: Array.isArray(raw.disabled) ? raw.disabled : [],
    paused: Boolean(raw.paused)
  };
}

async function updatePrefs(mutate) {
  const next = mutate(await readPrefs());
  await chrome.storage.sync.set({ [PREFS_KEY]: next });
}

export async function loadPrefs() {
  const prefs = await readPrefs();
  return { disabled: new Set(prefs.disabled), paused: prefs.paused };
}

export function setScopeDisabled(scope, blocked) {
  return updatePrefs((prefs) => {
    const set = new Set(prefs.disabled);
    if (blocked) set.add(scope);
    else set.delete(scope);
    return { ...prefs, disabled: [...set] };
  });
}

export function setPaused(paused) {
  return updatePrefs((prefs) => ({ ...prefs, paused }));
}

const snapshotKey = (tabId) => `${SNAPSHOT_PREFIX}${tabId}`;

export async function loadSnapshot(tabId) {
  const key = snapshotKey(tabId);
  const data = await chrome.storage.session.get(key);
  return data[key] ?? null;
}

export function saveSnapshot(tabId, snapshot) {
  return chrome.storage.session.set({ [snapshotKey(tabId)]: snapshot });
}

export function clearSnapshot(tabId) {
  return chrome.storage.session.remove(snapshotKey(tabId));
}

// One-time upgrade from v2 layout (scope-<name> keys plus paused) to the v3 single object.
export async function migrateLegacySettings() {
  const all = await chrome.storage.sync.get(null);
  const legacyKeys = Object.keys(all).filter((key) => key.startsWith("scope-") || key === "paused");
  if (!legacyKeys.length) return;

  const current = await readPrefs();
  const blocked = legacyKeys
    .filter((key) => all[key] === "disabled")
    .map((key) => key.slice("scope-".length));

  await chrome.storage.sync.set({
    [PREFS_KEY]: {
      disabled: [...new Set([...current.disabled, ...blocked])],
      paused: current.paused || Boolean(all.paused)
    }
  });
  await chrome.storage.sync.remove(legacyKeys.filter((key) => key.startsWith("scope-")).concat("paused"));
}
