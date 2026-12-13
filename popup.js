import { DO_NOT_DISABLE, PLEASE_DISABLE, SCOPE_GROUPS } from "./lib/scopes.js";
import { TAB_URL_FILTER, flowKeyOf, isAuthorizeUrl, parseScopes, unique, withScopes } from "./lib/core.js";
import { rewriteTab } from "./lib/rewrite.js";
import { loadPrefs, loadSnapshot, setPaused, setScopeDisabled } from "./lib/storage.js";

const $ = (id) => document.getElementById(id);
const ui = {
  master: $("master"),
  status: $("status"),
  statusText: $("status-text"),
  notice: $("notice"),
  flowTitle: $("flow-title"),
  flowMeta: $("flow-meta"),
  statRequested: $("stat-requested"),
  statRemoved: $("stat-removed"),
  statSent: $("stat-sent"),
  removed: $("removed"),
  current: $("current"),
  addSelect: $("add-select"),
  addBtn: $("add-btn"),
  groups: $("groups"),
  search: $("search"),
  prefsCount: $("prefs-count")
};

// Built once; later renders only touch checked state and visibility.
const prefRows = new Map(); // scope -> { input, row }
const prefGroups = [];      // { scopes, section, count }

let activeTab = null;
let view = { auth: false, current: [], original: [], removed: [], paused: false, disabled: new Set() };
let busy = false;
let refreshTimer = 0;
let noticeTimer = 0;

buildPreferences();
bindEvents();
refresh().catch(showError);

function bindEvents() {
  ui.master.addEventListener("change", () => run(onMasterChange));
  ui.addBtn.addEventListener("click", () => run(onAdd));
  ui.removed.addEventListener("click", onChipClick);
  ui.current.addEventListener("click", onChipClick);
  ui.search.addEventListener("input", applyFilter);
  ui.groups.addEventListener("change", onPrefChange);

  chrome.storage.onChanged.addListener((changes, area) => {
    if ((area === "sync" && changes.prefs) || area === "session") scheduleRefresh();
  });
  chrome.tabs.onUpdated.addListener(scheduleRefresh, { urls: TAB_URL_FILTER, properties: ["url", "status"] });
}

// Coalesces bursts of storage/tab events into one redraw.
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refresh().catch(showError), 60);
}

async function refresh() {
  const [tab, prefs] = await Promise.all([getActiveTab(), loadPrefs()]);
  activeTab = tab;

  const url = tab?.url ?? "";
  const auth = isAuthorizeUrl(url);
  const current = auth ? parseScopes(url) : [];

  let original = [];
  if (auth) {
    const snapshot = tab.id != null ? await loadSnapshot(tab.id) : null;
    const prior = snapshot && snapshot.flowKey === flowKeyOf(url) ? snapshot.original : [];
    original = unique([...prior, ...current]);
  }

  view = {
    auth,
    current,
    original,
    removed: original.filter((scope) => !current.includes(scope)),
    paused: prefs.paused,
    disabled: prefs.disabled
  };
  render();
}

function render() {
  const { auth, current, removed, original, paused } = view;

  ui.master.checked = !paused;
  ui.status.classList.toggle("paused", paused);
  ui.statusText.textContent = paused
    ? "Paused: scopes pass through untouched"
    : "Active: blocked scopes are stripped";

  ui.flowTitle.textContent = auth ? "Authorization request" : "No Discord authorize page";
  ui.flowMeta.textContent = auth
    ? "Scopes for the page open on this tab"
    : "Open a discord.com/oauth2/authorize link to manage its scopes.";

  ui.statRequested.textContent = original.length;
  ui.statRemoved.textContent = removed.length;
  ui.statSent.textContent = current.length;

  renderChips(ui.removed, removed, "restore", auth ? "Nothing removed" : "—");
  renderChips(ui.current, current, "remove", auth ? "No scopes in the URL" : "—");
  renderAddOptions(current);
  renderPreferenceState();
  applyFilter();
}

function renderChips(root, scopes, kind, emptyText) {
  root.replaceChildren();
  if (!scopes.length) {
    root.append(el("span", "empty", emptyText));
    return;
  }

  for (const scope of [...scopes].sort()) {
    const chip = el("span", kind === "restore" ? "chip removed" : "chip");
    const action = el("button", `chip-action ${kind}`, kind === "restore" ? "+" : "×");
    action.type = "button";
    action.dataset.scope = scope;
    action.dataset.kind = kind;
    action.title = kind === "restore" ? `Restore ${scope}` : `Remove and block ${scope}`;
    action.setAttribute("aria-label", action.title);
    action.disabled = !view.auth;
    chip.append(el("span", "", scope), action);
    root.append(chip);
  }
}

function renderAddOptions(current) {
  const have = new Set(current);
  ui.addSelect.replaceChildren();

  let available = 0;
  for (const group of SCOPE_GROUPS) {
    const free = group.scopes.filter((scope) => !have.has(scope));
    if (!free.length) continue;

    const optgroup = document.createElement("optgroup");
    optgroup.label = group.label;
    for (const scope of free) optgroup.append(new Option(scope, scope));
    ui.addSelect.append(optgroup);
    available += free.length;
  }

  if (!available) ui.addSelect.append(new Option("No scopes left to add", ""));
  ui.addSelect.disabled = !view.auth || available === 0;
  ui.addBtn.disabled = ui.addSelect.disabled;
}

function renderPreferenceState() {
  const blockedTotal = view.disabled.size;
  ui.prefsCount.textContent = blockedTotal ? `${blockedTotal} blocked` : "";

  for (const [scope, ref] of prefRows) {
    const blocked = view.disabled.has(scope);
    ref.input.checked = blocked;
    ref.row.classList.toggle("blocked", blocked);
  }
  for (const group of prefGroups) {
    const blocked = group.scopes.filter((scope) => view.disabled.has(scope)).length;
    group.count.textContent = `${blocked} blocked`;
  }
}

function buildPreferences() {
  const fragment = document.createDocumentFragment();

  for (const group of SCOPE_GROUPS) {
    const section = el("section", "group");
    const count = el("span", "group-count");
    const head = el("div", "group-head");
    head.append(el("span", "", group.label), count);
    section.append(head);

    for (const scope of group.scopes) {
      const row = el("label", "pref-row");
      const name = el("span", "pref-name", scope);
      row.append(name);

      if (DO_NOT_DISABLE.includes(scope)) {
        row.append(tag("ban", "?", "Disabling this may break apps"));
      }
      if (PLEASE_DISABLE.includes(scope)) {
        row.append(tag("warn", "!", "Recommended to block for privacy"));
      }

      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("role", "switch");
      input.dataset.scope = scope;

      const switchEl = el("span", "switch small");
      switchEl.append(input, el("span", "track"));
      row.append(switchEl);

      prefRows.set(scope, { input, row });
      section.append(row);
    }

    prefGroups.push({ scopes: group.scopes, section, count });
    fragment.append(section);
  }

  ui.groups.replaceChildren(fragment);
}

function applyFilter() {
  const query = ui.search.value.trim().toLowerCase();

  for (const group of prefGroups) {
    let visible = 0;
    for (const scope of group.scopes) {
      const show = !query || scope.includes(query);
      prefRows.get(scope).row.hidden = !show;
      if (show) visible++;
    }
    group.section.hidden = visible === 0;
  }
}

/* ---------- actions ---------- */

async function onPrefChange(event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.scope) return;

  try {
    const blocked = input.checked;
    await setScopeDisabled(input.dataset.scope, blocked);
    if (blocked && view.auth) await rewriteTab(activeTab.id, activeTab.url);
  } catch (error) {
    showError(error);
  }
}

async function onMasterChange() {
  const paused = !ui.master.checked;
  await setPaused(paused);
  if (!paused && view.auth) await rewriteTab(activeTab.id, activeTab.url);
}

async function onAdd() {
  const scope = ui.addSelect.value;
  if (!scope || !view.auth) return;

  await setScopeDisabled(scope, false);
  await chrome.tabs.update(activeTab.id, {
    url: withScopes(activeTab.url, [...view.current, scope])
  });
}

function onChipClick(event) {
  const button = event.target.closest("button[data-scope]");
  if (!button || button.disabled) return;

  const scope = button.dataset.scope;
  run(() => (button.dataset.kind === "restore" ? restoreScope(scope) : removeScope(scope)));
}

async function restoreScope(scope) {
  await setScopeDisabled(scope, false);

  // Rebuild the URL in the site's original order, including the restored scope.
  const next = view.original.filter((item) => view.current.includes(item) || item === scope);
  await chrome.tabs.update(activeTab.id, { url: withScopes(activeTab.url, next) });
}

async function removeScope(scope) {
  await setScopeDisabled(scope, true);

  if (view.paused) {
    notify("Rewrites are paused. Resume them to strip this scope.", "info");
    return;
  }
  await rewriteTab(activeTab.id, activeTab.url);
}

/* ---------- helpers ---------- */

// Serializes user actions so rapid clicks can't interleave storage writes and navigations.
async function run(task) {
  if (busy) return;
  busy = true;
  try {
    await task();
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function tag(kind, text, title) {
  const node = el("em", `tag ${kind}`, text);
  node.title = title;
  return node;
}

function notify(message, kind = "error") {
  ui.notice.textContent = message;
  ui.notice.className = `notice ${kind === "info" ? "info" : ""}`;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ui.notice.classList.add("hidden"), 4000);
}

function showError(error) {
  notify(error instanceof Error ? error.message : String(error));
}
