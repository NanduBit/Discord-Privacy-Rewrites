# Discord Privacy Rewrites

<p align="center">
  <img src="https://github.com/user-attachments/assets/9b040f68-9bb5-4b5a-a197-43040d182b13" width="32%" alt="Extension screenshot 1" />
  <img src="https://github.com/user-attachments/assets/6bdb7c67-fd6c-4bf8-a500-450eae96b907" width="32%" alt="Extension screenshot 2" />
  <img src="https://github.com/user-attachments/assets/43b9e5d4-adec-4e0f-b9f7-7ce0fb0f8669" width="32%" alt="Extension screenshot 3" />
</p>

Removes privacy-invasive OAuth scopes from Discord authorization requests before you approve them.

This version (3.0) is a rewrite of the popup, the storage layer, and the background worker. It is also available as a Tampermonkey userscript; see [Userscript](#tampermonkey-userscript).

## What changed in 3.0

**Interface**
- Redesigned popup: status pill, big on/off switch, and counts for requested, removed, and sent scopes.
- Scope chips for "Removed" (tap `+` to restore) and "Currently requested" (tap `×` to remove and block).
- Preferences grouped by purpose (Identity, Servers, Messages & DMs, Activity & RPC, Developer) with a filter box.
- Toolbar badge shows how many scopes were removed on the current tab.
- Adding a scope uses a native grouped dropdown, so it works with the keyboard and screen readers.

**Efficiency**
- Background only wakes for Discord authorize URLs (event filter), not for every tab event.
- All preferences are a single `chrome.storage.sync` object: one read and one write per change, instead of 28 keys.
- Per-tab snapshots live in `chrome.storage.session`, which is cleared when the tab closes or the browser restarts, so nothing accumulates.
- Storage is written only when the snapshot changes.
- Duplicate navigation events for the same URL are coalesced into one tab update.
- The popup builds its preference list once and only updates checkboxes afterward, instead of rebuilding the DOM on every event.
- Popup refreshes are debounced.

**Behavior changes**
- If every scope on a request is blocked, the extension leaves the request alone. Sending an empty scope list only produces an error page.
- Scope preferences from 2.x are migrated automatically on update.

## Installation (Chrome / Chromium / Edge)

1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Enable Developer mode.
4. Click Load unpacked and select this folder.

## Usage

1. Open a Discord authorization link (`https://discord.com/oauth2/authorize?...`).
2. Open the extension popup.
3. Use **Default preferences** to choose which scopes to block by default.
4. Use **Currently requested** and **Removed** to adjust this one request.

For best results, de-authorize existing apps first, then re-authorize them with your preferred scopes.

## Tampermonkey userscript

`discord-oauth-privacy-rewrites.user.js` does the same job without an extension.

1. Install [Tampermonkey](https://www.tampermonkey.net/) (or Violentmonkey).
2. Open the `.user.js` file in the browser and confirm the install prompt.
3. Visit a Discord authorize page. A **🛡 Scopes** button appears in the top-right corner and scales with your window size.

The userscript runs at `document-start`, so it strips scopes before Discord's page renders. Preferences are stored in the userscript manager's storage and apply across all Discord tabs. The per-request history is kept in the tab's `sessionStorage`. The panel supports the same actions as the popup.

## Permissions

- Extension: `tabs` (read the URL of Discord authorize tabs and update them), `storage` (preferences and per-tab snapshots), and host access to `discord.com` and its subdomains.
- Userscript: runs only on the three Discord authorize URL patterns. It needs `GM_getValue`/`GM_setValue` for preferences and `unsafeWindow` to hook `history.pushState` for single-page navigations.

## Privacy

Everything runs in your browser. Preferences are stored locally (or synced through your own browser account for the extension). No telemetry or external requests are made.

## Project structure

- `background.js`: filtered tab listener and install-time migration.
- `lib/core.js`: pure rewrite logic (no browser APIs), used by the popup and the background. Tested in Node.
- `lib/rewrite.js`: applies a plan to a tab and updates the badge.
- `lib/storage.js`: preferences, per-tab snapshots, and the v2 migration.
- `lib/scopes.js`: scope list, groups, and risk markers.
- `popup.html`, `popup.css`, `popup.js`: popup UI.
- `test/`: Node tests (`npm test`).

## Credits

Made with ❤️ by [Nandu](https://github.com/nandubit) ([@nandubit](https://github.com/nandubit)).
Project page: https://github.com/nandubit/discord-privacy-rewrites

## License

GPL-3.0. See `LICENSE`.
