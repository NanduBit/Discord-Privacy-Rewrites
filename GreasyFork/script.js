// ==UserScript==
// @name         Discord Privacy Rewrites
// @namespace    https://github.com/nandubit
// @version      3.0.1
// @description  Strips privacy-invasive scopes from Discord OAuth authorize pages before they load, with a panel to manage them per request.
// @author       Nandu (@nandubit)
// @homepageURL  https://github.com/nandubit/discord-privacy-rewrites
// @supportURL   https://github.com/nandubit/discord-privacy-rewrites/issues
// @license      MIT
// @match        https://discord.com/oauth2/authorize*
// @match        https://canary.discord.com/oauth2/authorize*
// @match        https://ptb.discord.com/oauth2/authorize*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-start
// @noframes
// ==/UserScript==

(function () {
  "use strict";

  const PREFS_KEY = "dopr.prefs.v3";
  const FLOW_KEY = "dopr.flow";
  const AUTHORIZE_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord\.com\/oauth2\/authorize(?:[/?#]|$)/;

  // Keep in sync with lib/scopes.js in the browser extension.
  const SCOPE_GROUPS = [
    { label: "Identity", scopes: ["identify", "identify.premium", "email", "connections", "relationships.read"] },
    { label: "Servers", scopes: ["guilds", "guilds.join", "guilds.members.read", "bot", "webhook.incoming"] },
    { label: "Messages & DMs", scopes: ["messages.read", "dm_channels.read", "gdm.join"] },
    {
      label: "Activity, voice & RPC",
      scopes: [
        "activities.read", "activities.write", "voice", "rpc", "rpc.activities.write",
        "rpc.voice.read", "rpc.voice.write", "rpc.notifications.read"
      ]
    },
    {
      label: "Developer",
      scopes: [
        "role_connections.write", "applications.builds.upload", "applications.builds.read",
        "applications.store.update", "applications.entitlements", "applications.commands",
        "applications.commands.update", "applications.commands.permissions.update"
      ]
    }
  ];
  const DO_NOT_DISABLE = new Set([
    "bot", "applications.commands", "guilds", "identify", "applications.entitlements", "role_connections.write"
  ]);
  const PLEASE_DISABLE = new Set(["guilds.join", "gdm.join", "dm_channels.read"]);

  /* ------------------------------------------------------------------ *
   * Pure logic (mirrors lib/core.js in the extension)
   * ------------------------------------------------------------------ */

  const unique = (list) => [...new Set(list.filter(Boolean))];

  function parseScopes(url) {
    try {
      const raw = new URL(url).searchParams.get("scope");
      return raw ? unique(raw.trim().split(/\s+/)) : [];
    } catch {
      return [];
    }
  }

  function flowKeyOf(url) {
    const u = new URL(url);
    u.searchParams.delete("scope");
    u.searchParams.sort();
    return `${u.origin}${u.pathname}?${u.searchParams.toString()}`;
  }

  function withScopes(url, scopes) {
    const u = new URL(url);
    u.searchParams.set("scope", unique(scopes).join(" "));
    return u.toString();
  }

  function planRewrite({ url, disabled, paused, previous }) {
    const scopes = parseScopes(url);
    const flowKey = flowKeyOf(url);
    const sameFlow = Boolean(previous) && previous.flowKey === flowKey;
    const original = unique([...(sameFlow ? previous.original : []), ...scopes]);

    let finalScopes = scopes;
    if (!paused && scopes.length) {
      const kept = scopes.filter((scope) => !disabled.has(scope));
      if (kept.length) finalScopes = kept;
    }

    const removed = original.filter((scope) => !finalScopes.includes(scope));
    const target = finalScopes.length !== scopes.length ? withScopes(url, finalScopes) : null;
    return { original, finalScopes, removed, target, snapshot: { flowKey, original } };
  }

  /* ------------------------------------------------------------------ *
   * Persistence: prefs are cross-site (GM storage); the per-tab flow
   * snapshot lives in sessionStorage, which is already scoped to the tab.
   * ------------------------------------------------------------------ */

  function readPrefs() {
    const raw = GM_getValue(PREFS_KEY, null) || {};
    return {
      disabled: Array.isArray(raw.disabled) ? raw.disabled : [],
      paused: Boolean(raw.paused)
    };
  }

  function updatePrefs(mutate) {
    GM_setValue(PREFS_KEY, mutate(readPrefs()));
  }

  function setScopeDisabled(scope, blocked) {
    updatePrefs((prefs) => {
      const set = new Set(prefs.disabled);
      if (blocked) set.add(scope);
      else set.delete(scope);
      return { ...prefs, disabled: [...set] };
    });
  }

  function setPaused(paused) {
    updatePrefs((prefs) => ({ ...prefs, paused }));
  }

  function readSnapshot() {
    try {
      return JSON.parse(sessionStorage.getItem(FLOW_KEY)) || null;
    } catch {
      return null;
    }
  }

  function writeSnapshot(snapshot) {
    try {
      sessionStorage.setItem(FLOW_KEY, JSON.stringify(snapshot));
    } catch {
      /* storage unavailable: rewriting still works, only the "removed" history is lost */
    }
  }

  function originalScopesFor(url) {
    const prev = readSnapshot();
    const prior = prev && prev.flowKey === flowKeyOf(url) ? prev.original : [];
    return unique([...prior, ...parseScopes(url)]);
  }

  /* ------------------------------------------------------------------ *
   * Core action: runs before the page renders.
   * Returns true when it started a navigation, so main() can stop.
   * ------------------------------------------------------------------ */

  function applyRewrite() {
    const url = location.href;
    if (!AUTHORIZE_RE.test(url)) return false;

    const prefs = readPrefs();
    const plan = planRewrite({
      url,
      disabled: new Set(prefs.disabled),
      paused: prefs.paused,
      previous: readSnapshot()
    });
    writeSnapshot(plan.snapshot);

    if (!plan.target) return false;
    location.replace(plan.target);
    return true;
  }

  /* ------------------------------------------------------------------ *
   * Entry point
   * ------------------------------------------------------------------ */

  let panel = null;

  function main() {
    if (applyRewrite()) return; // page is being replaced with the filtered URL

    hookHistory();
    registerMenu();

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mountPanel, { once: true });
    } else {
      mountPanel();
    }
  }

  // Discord can change the URL with pushState; re-check so SPA-style flows are covered too.
  function hookHistory() {
    const page = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    for (const method of ["pushState", "replaceState"]) {
      const original = page.history[method];
      page.history[method] = function (...args) {
        const result = original.apply(this, args);
        try {
          applyRewrite();
        } catch (error) {
          console.error("[Privacy Rewrites]", error);
        }
        return result;
      };
    }
  }

  function registerMenu() {
    if (typeof GM_registerMenuCommand !== "function") return;

    GM_registerMenuCommand("Open scope panel", () => panel?.toggle(true));
    GM_registerMenuCommand("Pause / resume rewrites", () => {
      const wasPaused = readPrefs().paused;
      setPaused(!wasPaused);
      if (wasPaused) applyRewrite();
    });
  }

  /* ------------------------------------------------------------------ *
   * UI: Shadow DOM so Discord's CSS can't leak in or out.
   * ------------------------------------------------------------------ */

  const STYLE = `
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }

    /* Everything is in em, so one font-size variable scales the whole panel with the viewport. */
    .fab, .panel {
      --fs: clamp(12px, calc(0.45vw + 9px), 15px);
      font-family: system-ui, "Segoe UI", sans-serif;
      font-size: var(--fs);
      line-height: 1.4;
      color: #f2f3f5;
    }

    .fab {
      font-weight: 600; line-height: 1; color: #f2f3f5; white-space: nowrap;
      background: rgba(12, 13, 16, 0.55); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 999px;
      -webkit-backdrop-filter: blur(14px) saturate(130%); backdrop-filter: blur(14px) saturate(130%);
      padding: 0.8em 1.1em; cursor: pointer; box-shadow: 0 0.4em 1.2em rgba(0, 0, 0, 0.35);
    }
    .fab:hover { background: rgba(12, 13, 16, 0.7); }
    .fab:focus-visible { outline: 2px solid #b5bdfb; outline-offset: 3px; }

    .panel {
      /* Fixed so it can live in the top layer (Popover API) above site dialogs.
         Top/right/max-height are set from JS so the panel hangs under the button. */
      position: fixed; inset: auto; margin: 0;
      width: min(clamp(280px, 28vw, 440px), calc(100vw - 32px));
      overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain;
      padding: 0.9em; border-radius: 0.95em;
      background: rgba(12, 13, 16, 0.55);
      -webkit-backdrop-filter: blur(14px) saturate(130%); backdrop-filter: blur(14px) saturate(130%);
      border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 1em 2.4em rgba(0, 0, 0, 0.45);
    }

    .head { display: flex; align-items: center; gap: 0.7em; }
    .titles { flex: 1; min-width: 0; }
    .title { font-weight: 700; font-size: 1.08em; }
    .status { margin-top: 0.2em; font-size: 0.92em; color: #8be3b0; }
    .status[data-paused="true"] { color: #ffb3b5; }
    .close {
      background: none; border: 0; color: #b5bac1; font-size: 1.5em; line-height: 1;
      cursor: pointer; padding: 0 0.2em;
    }

    .switch { position: relative; display: inline-flex; width: 2.8em; height: 1.55em; flex: none; cursor: pointer; }
    .switch input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
    .track { position: absolute; inset: 0; border-radius: 999px; background: #4e5058; pointer-events: none; transition: background 0.15s; }
    .track::after {
      content: ""; position: absolute; top: 0.15em; left: 0.15em; width: 1.23em; height: 1.23em;
      border-radius: 50%; background: #fff; transition: transform 0.15s;
    }
    .switch input:checked + .track { background: #23a55a; }
    .switch input:checked + .track::after { transform: translateX(1.23em); }
    .switch input:focus-visible + .track { outline: 2px solid #b5bdfb; outline-offset: 2px; }
    .switch.small { width: 2.3em; height: 1.3em; }
    .switch.small .track::after { width: 1em; height: 1em; }
    .switch.small input:checked + .track { background: #5865f2; }
    .switch.small input:checked + .track::after { transform: translateX(1em); }

    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.45em; margin: 0.9em 0; }
    .stat { display: flex; flex-direction: column; align-items: center; padding: 0.55em 0.3em; border-radius: 0.7em; background: rgba(255, 255, 255, 0.07); }
    .stat b { font-size: 1.38em; line-height: 1.1; }
    .stat span { font-size: 0.77em; text-transform: uppercase; letter-spacing: 0.06em; color: #b5bac1; }
    .stat.removed b { color: #ff9ca0; }
    .stat.sent b { color: #8be3b0; }

    .label {
      margin: 0.75em 0 0.45em; font-size: 0.85em; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.06em; color: #b5bac1; display: flex; justify-content: space-between; align-items: baseline; gap: 0.5em;
    }
    .label i { font-style: normal; font-weight: 400; text-transform: none; letter-spacing: 0; }
    .chips { display: flex; flex-wrap: wrap; gap: 0.45em; min-height: 1.6em; }
    .chip {
      display: inline-flex; align-items: center; gap: 0.45em; padding: 0.25em 0.25em 0.25em 0.7em; border-radius: 999px;
      background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.12); font: 0.92em/1.2 ui-monospace, Consolas, monospace;
      max-width: 100%; min-width: 0;
    }
    .chip > span:first-child { min-width: 0; overflow-wrap: anywhere; }
    .chip.removed { background: rgba(242, 63, 67, 0.12); border-color: rgba(242, 63, 67, 0.35); color: #ffc9cb; }
    .empty { font-size: 0.92em; font-style: italic; color: #b5bac1; }
    .act {
      width: 1.45em; height: 1.45em; border: 0; border-radius: 50%; padding: 0; cursor: pointer; flex: none;
      display: grid; place-items: center; font-size: 1em; line-height: 1; color: inherit;
    }
    .act.restore { background: rgba(88, 101, 242, 0.32); color: #e3e6ff; }
    .act.remove { background: rgba(242, 63, 67, 0.2); color: #ffb3b5; }

    .addrow { display: flex; gap: 0.45em; margin-top: 0.75em; }
    .addrow { justify-content: flex-end; }
    .picker { position: relative; }
    .picker-btn {
      list-style: none; cursor: pointer; user-select: none; display: flex; align-items: center; gap: 0.5em;
      padding: 0.45em 0.6em; border-radius: 0.6em; background: rgba(0, 0, 0, 0.3);
      border: 1px solid rgba(255, 255, 255, 0.12); color: #f2f3f5; font: 0.92em system-ui, sans-serif;
    }
    .picker-btn::-webkit-details-marker { display: none; }
    .picker-btn:focus-visible { outline: 2px solid #b5bdfb; outline-offset: 2px; }
    .picker-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .picker-btn::after {
      content: ""; width: 0.45em; height: 0.45em; flex: none;
      border-right: 2px solid currentColor; border-bottom: 2px solid currentColor;
      transform: rotate(45deg); margin-top: -0.2em; transition: transform 0.15s;
    }
    .picker[open] .picker-btn::after { transform: rotate(-135deg); margin-top: 0.2em; }
    .picker-menu {
      margin-top: 0.3em; max-height: 14em; overflow-y: auto; overscroll-behavior: contain;
      border-radius: 0.6em; background: rgba(12, 13, 16, 0.8); border: 1px solid rgba(255, 255, 255, 0.12);
      padding: 0.25em;
    }
    .pick-group-title {
      font-size: 0.75em; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
      color: #b5bac1; padding: 0.4em 0.45em 0.2em;
    }
    .pick-row {
      display: flex; align-items: center; gap: 0.5em; padding: 0.3em 0.45em; border-radius: 0.45em;
      cursor: pointer; font: 0.88em ui-monospace, Consolas, monospace; overflow-wrap: anywhere;
    }
    .pick-row:hover { background: rgba(255, 255, 255, 0.08); }
    .pick-row input { accent-color: #5865f2; margin: 0; width: 0.95em; height: 0.95em; flex: none; }
    .btn.ghost { background: rgba(255, 255, 255, 0.06); border-color: rgba(255, 255, 255, 0.14); }
    .btn {
      padding: 0.45em 0.9em; border-radius: 0.6em; border: 1px solid #4752c4; cursor: pointer; font-weight: 600;
      background: linear-gradient(180deg, #5865f2, #4752c4); color: #fff; font-size: 1em;
    }
    .btn:disabled { opacity: 0.45; cursor: default; }

    .group { border-top: 1px solid rgba(255, 255, 255, 0.12); margin-top: 0.45em; padding-top: 0.45em; }
    .group-head {
      display: flex; justify-content: space-between; font-size: 0.85em; font-weight: 700;
      text-transform: uppercase; letter-spacing: 0.06em; color: #b5bac1; margin-bottom: 0.15em;
    }
    .group-count { text-transform: none; letter-spacing: 0; font-weight: 400; }
    .pref-row { display: flex; align-items: center; gap: 0.6em; padding: 0.38em 0.45em; border-radius: 0.6em; cursor: pointer; }
    .pref-row:hover { background: rgba(255, 255, 255, 0.07); }
    .pref-name {
      flex: 1; min-width: 0; font: 0.92em ui-monospace, Consolas, monospace;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .pref-row.blocked .pref-name { color: #b5bac1; text-decoration: line-through; }
    .tag { font-style: normal; font-size: 0.77em; font-weight: 700; line-height: 1; padding: 0.25em 0.45em; border-radius: 999px; flex: none; }
    .tag.ban { background: rgba(88, 101, 242, 0.25); color: #c9ceff; }
    .tag.warn { background: rgba(242, 63, 67, 0.2); color: #ffb3b5; }

    .notice {
      margin-bottom: 0.6em; padding: 0.55em 0.7em; border-radius: 0.6em; font-size: 0.92em;
      background: rgba(88, 101, 242, 0.14); border: 1px solid rgba(88, 101, 242, 0.45); color: #dfe3ff;
    }
    .prefs { margin-top: 0.75em; }
    .prefs > summary {
      list-style: none; cursor: pointer; display: flex; align-items: center; padding: 0.45em 0.2em;
      border-radius: 0.5em; user-select: none; font-size: 0.85em; font-weight: 700;
      text-transform: uppercase; letter-spacing: 0.06em; color: #b5bac1;
    }
    .prefs > summary::-webkit-details-marker { display: none; }
    .prefs > summary:hover { color: #f2f3f5; }
    .prefs > summary:focus-visible { outline: 2px solid #b5bdfb; outline-offset: 2px; }
    .prefs > summary::after {
      content: ""; width: 0.5em; height: 0.5em; flex: none; margin-left: 0.6em; margin-top: -0.25em;
      border-right: 2px solid currentColor; border-bottom: 2px solid currentColor;
      transform: rotate(45deg); transition: transform 0.15s;
    }
    .prefs[open] > summary::after { transform: rotate(-135deg); margin-top: 0.25em; }
    .prefs-count { margin-left: auto; text-transform: none; letter-spacing: 0; font-weight: 400; }
    .prefs-count:empty { display: none; }
    .legend {
      display: flex; flex-wrap: wrap; gap: 0.4em 0.9em; margin-top: 0.75em; padding-top: 0.6em;
      border-top: 1px solid rgba(255, 255, 255, 0.12); font-size: 0.85em; color: #b5bac1;
    }
    .legend span { display: inline-flex; align-items: center; gap: 0.35em; }
    .credit {
      margin-top: 0.75em; padding-top: 0.5em; border-top: 1px solid rgba(255, 255, 255, 0.12);
      text-align: center; font-size: 0.78em; color: #949ba4;
    }
    .credit a { color: #b5bdfb; text-decoration: none; }
    .credit a:hover { text-decoration: underline; }
    .credit a:focus-visible { outline: 2px solid #b5bdfb; outline-offset: 2px; border-radius: 2px; }
  `;

  const TEMPLATE = `
    <button class="fab" type="button" aria-expanded="false" aria-controls="panel" data-role="fab">🛡 Scopes</button>
    <section class="panel" id="panel" popover="manual" role="dialog" aria-label="Discord Privacy Rewrites">
      <header class="head">
        <div class="titles">
          <div class="title">Discord Privacy Rewrites</div>
          <div class="status" data-role="status"></div>
        </div>
        <label class="switch" title="Pause or resume rewrites">
          <input type="checkbox" role="switch" aria-label="Rewrites enabled" data-role="master" />
          <span class="track"></span>
        </label>
        <button class="close" type="button" aria-label="Close panel" data-role="close">×</button>
      </header>

      <div class="stats">
        <div class="stat"><b data-role="requested">0</b><span>Requested</span></div>
        <div class="stat removed"><b data-role="removed">0</b><span>Removed</span></div>
        <div class="stat sent"><b data-role="sent">0</b><span>Sent</span></div>
      </div>

      <div class="notice" data-role="notice" hidden></div>

      <div class="label">Removed by Privacy Rewrites <i>tap + to restore</i></div>
      <div class="chips" data-role="removed-list"></div>

      <div class="label">Currently requested <i>× removes and blocks</i></div>
      <div class="chips" data-role="current-list"></div>

      <div class="label">Add scopes</div>
      <details class="picker" data-role="picker">
        <summary class="picker-btn"><span class="picker-label" data-role="picker-label">Select scopes</span></summary>
        <div class="picker-menu" data-role="add-list"></div>
      </details>
      <div class="addrow">
        <button class="btn ghost" type="button" data-role="clear">Clear</button>
        <button class="btn" type="button" data-role="add" disabled>Add selected</button>
      </div>

      <details class="prefs" data-role="prefs">
        <summary>
          <span>Default preferences</span>
          <span class="prefs-count" data-role="prefs-count"></span>
        </summary>
        <div data-role="groups"></div>
        <div class="legend">
          <span><em class="tag ban">?</em> may break apps</span>
          <span><em class="tag warn">!</em> recommended to block</span>
          <span>Switch on = blocked</span>
        </div>
      </details>

      <footer class="credit">
        Made with ❤️ by <a href="https://github.com/nandubit" target="_blank" rel="noopener noreferrer">Nandu</a>
      </footer>
    </section>
  `;

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function adoptStyles(root) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLE);
      root.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement("style");
      style.textContent = STYLE;
      root.append(style);
    }
  }

  function mountPanel() {
    if (document.getElementById("dopr-host")) return;

    const host = document.createElement("div");
    host.id = "dopr-host";
    host.style.cssText = "all: initial; position: fixed; z-index: 2147483647; top: clamp(10px, 2.2vh, 24px); right: clamp(10px, 2vw, 24px);";

    const root = host.attachShadow({ mode: "open" });
    adoptStyles(root);
    root.innerHTML = TEMPLATE;
    (document.body || document.documentElement).append(host);

    panel = createPanel(root);
    panel.render();
  }

  function createPanel(root) {
    const q = (selector) => root.querySelector(selector);
    const fab = q('[data-role="fab"]');
    const panelEl = q("#panel");
    const master = q('[data-role="master"]');
    const statusEl = q('[data-role="status"]');
    const noticeEl = q('[data-role="notice"]');
    const requestedEl = q('[data-role="requested"]');
    const removedEl = q('[data-role="removed"]');
    const sentEl = q('[data-role="sent"]');
    const removedList = q('[data-role="removed-list"]');
    const currentList = q('[data-role="current-list"]');
    const addList = q('[data-role="add-list"]');
    const picker = q('[data-role="picker"]');
    const pickerLabel = q('[data-role="picker-label"]');
    const addBtn = q('[data-role="add"]');
    const clearBtn = q('[data-role="clear"]');
    const selectedToAdd = new Set();

    function updateAddButton() {
      const count = selectedToAdd.size;
      addBtn.disabled = count === 0;
      addBtn.textContent = count ? `Add ${count} scope${count === 1 ? "" : "s"}` : "Add selected";
      pickerLabel.textContent = count ? `${count} selected` : "Select scopes";
    }
    const prefsCount = q('[data-role="prefs-count"]');
    const groupsEl = q('[data-role="groups"]');

    const prefRows = new Map(); // scope -> { input, row }
    const prefGroups = [];      // { scopes, section, count }
    buildPreferences();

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
          row.append(el("span", "pref-name", scope));

          if (DO_NOT_DISABLE.has(scope)) {
            const tag = el("em", "tag ban", "?");
            tag.title = "Disabling this may break apps";
            row.append(tag);
          }
          if (PLEASE_DISABLE.has(scope)) {
            const tag = el("em", "tag warn", "!");
            tag.title = "Recommended to block for privacy";
            row.append(tag);
          }

          const input = document.createElement("input");
          input.type = "checkbox";
          input.setAttribute("role", "switch");
          input.dataset.scope = scope;

          const sw = el("span", "switch small");
          sw.append(input, el("span", "track"));
          row.append(sw);

          prefRows.set(scope, { input, row });
          section.append(row);
        }

        prefGroups.push({ scopes: group.scopes, section, count });
        fragment.append(section);
      }
      groupsEl.replaceChildren(fragment);
    }

    function chip(scope, kind) {
      const span = el("span", kind === "restore" ? "chip removed" : "chip");
      span.append(el("span", "", scope));
      const button = el("button", `act ${kind}`, kind === "restore" ? "+" : "×");
      button.type = "button";
      button.dataset.scope = scope;
      button.dataset.kind = kind;
      button.title = kind === "restore" ? `Restore ${scope}` : `Remove and block ${scope}`;
      button.setAttribute("aria-label", button.title);
      span.append(button);
      return span;
    }

    function notice(message) {
      noticeEl.textContent = message;
      noticeEl.hidden = false;
      clearTimeout(notice.timer);
      notice.timer = setTimeout(() => { noticeEl.hidden = true; }, 3500);
    }

    function render() {
      const url = location.href;
      const prefs = readPrefs();
      const current = parseScopes(url);
      const original = originalScopesFor(url);
      const removed = original.filter((scope) => !current.includes(scope));

      fab.textContent = removed.length ? `🛡 Scopes −${removed.length}` : "🛡 Scopes";
      master.checked = !prefs.paused;
      statusEl.dataset.paused = String(prefs.paused);
      statusEl.textContent = prefs.paused
        ? "Paused: scopes pass through untouched"
        : "Active: blocked scopes are stripped";

      requestedEl.textContent = original.length;
      removedEl.textContent = removed.length;
      sentEl.textContent = current.length;

      removedList.replaceChildren(...(removed.length
        ? [...removed].sort().map((scope) => chip(scope, "restore"))
        : [el("span", "empty", "Nothing removed")]));
      currentList.replaceChildren(...(current.length
        ? [...current].sort().map((scope) => chip(scope, "remove"))
        : [el("span", "empty", "No scopes in the URL")]));

      const have = new Set(current);
      for (const scope of [...selectedToAdd]) {
        if (have.has(scope)) selectedToAdd.delete(scope);
      }

      addList.replaceChildren();
      let available = 0;
      for (const group of SCOPE_GROUPS) {
        const free = group.scopes.filter((scope) => !have.has(scope));
        if (!free.length) continue;

        addList.append(el("div", "pick-group-title", group.label));
        for (const scope of free) {
          const row = el("label", "pick-row");
          const box = document.createElement("input");
          box.type = "checkbox";
          box.dataset.scope = scope;
          box.checked = selectedToAdd.has(scope);
          row.append(box, el("span", "", scope));
          addList.append(row);
        }
        available += free.length;
      }
      if (!available) addList.append(el("span", "empty", "No scopes left to add"));
      updateAddButton();

      const blockedSet = new Set(prefs.disabled);
      prefsCount.textContent = prefs.disabled.length ? `${prefs.disabled.length} blocked` : "";
      for (const [scope, ref] of prefRows) {
        const blocked = blockedSet.has(scope);
        ref.input.checked = blocked;
        ref.row.classList.toggle("blocked", blocked);
      }
      for (const group of prefGroups) {
        const blocked = group.scopes.filter((scope) => blockedSet.has(scope)).length;
        group.count.textContent = `${blocked} blocked`;
      }
    }

    // Popover API puts the panel in the top layer, above Discord's own dialogs.
    // Browsers without it fall back to the hidden attribute.
    const canPopover = typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;
    let open = false;

    function position() {
      const rect = fab.getBoundingClientRect();
      const top = Math.round(rect.bottom + 8);
      panelEl.style.top = `${top}px`;
      panelEl.style.right = `${Math.round(window.innerWidth - rect.right)}px`;
      panelEl.style.maxHeight = `${Math.max(160, window.innerHeight - top - 12)}px`;
    }

    function toggle(force = !open) {
      open = force;
      if (open) {
        position();
        if (canPopover) {
          if (!panelEl.matches(":popover-open")) panelEl.showPopover();
        } else {
          panelEl.hidden = false;
        }
        render();
      } else if (canPopover) {
        if (panelEl.matches(":popover-open")) panelEl.hidePopover();
      } else {
        panelEl.hidden = true;
      }
      fab.setAttribute("aria-expanded", String(open));
    }

    if (!canPopover) panelEl.hidden = true;

    fab.addEventListener("click", () => toggle());
    q('[data-role="close"]').addEventListener("click", () => toggle(false));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && open) toggle(false);
    });
    window.addEventListener("resize", () => {
      if (open) position();
    });

    master.addEventListener("change", () => {
      const paused = !master.checked;
      setPaused(paused);
      if (!paused) applyRewrite();
      render();
    });


    groupsEl.addEventListener("change", (event) => {
      const scope = event.target.dataset?.scope;
      if (!scope) return;
      const blocked = event.target.checked;
      setScopeDisabled(scope, blocked);
      if (blocked) applyRewrite();
      render();
    });

    // Event delegation: one listener for every chip.
    const onChip = (event) => {
      const button = event.target.closest?.("button[data-scope]");
      if (!button) return;

      const scope = button.dataset.scope;
      if (button.dataset.kind === "restore") {
        setScopeDisabled(scope, false);
        const url = location.href;
        const current = parseScopes(url);
        const next = originalScopesFor(url).filter((item) => current.includes(item) || item === scope);
        location.replace(withScopes(url, next));
        return;
      }

      setScopeDisabled(scope, true);
      if (readPrefs().paused) {
        notice("Rewrites are paused. Resume them to strip this scope.");
        render();
        return;
      }
      applyRewrite();
      render();
    };
    removedList.addEventListener("click", onChip);
    currentList.addEventListener("click", onChip);

    // Track selections without re-rendering the menu.
    addList.addEventListener("change", (event) => {
      const box = event.target;
      if (box.tagName !== "INPUT" || !box.dataset.scope) return;

      if (box.checked) selectedToAdd.add(box.dataset.scope);
      else selectedToAdd.delete(box.dataset.scope);
      updateAddButton();
    });

    addBtn.addEventListener("click", () => {
      if (!selectedToAdd.size) return;
      const picked = [...selectedToAdd];
      selectedToAdd.clear();
      picker.open = false;

      updatePrefs((prefs) => ({ ...prefs, disabled: prefs.disabled.filter((s) => !picked.includes(s)) }));
      const url = location.href;
      location.replace(withScopes(url, [...parseScopes(url), ...picked]));
    });

    clearBtn.addEventListener("click", () => {
      selectedToAdd.clear();
      render();
    });

    return { toggle, render };
  }

  main();
})();
