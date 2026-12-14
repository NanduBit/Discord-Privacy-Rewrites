<p align="center">
  <img src="icon32.png" width="90" height="90" alt="Discord Privacy Rewrites Logo" />
</p>

<h1 align="center">Discord Privacy Rewrites</h1>

<p align="center">
  <strong>Take control of your Discord OAuth permissions.</strong>
</p>
<img width="1280" height="800" alt="79103" src="https://github.com/user-attachments/assets/dc8a6ed2-7bf7-4a57-9f77-69601bee11f0" />

<details>
  <summary>Screenshots (Click to expand)</summary>

  <p align="center">
    <img src="https://github.com/user-attachments/assets/9b040f68-9bb5-4b5a-a197-43040d182b13" width="32%" alt="Extension screenshot 1" />
    <img src="https://github.com/user-attachments/assets/6bdb7c67-fd6c-4bf8-a500-450eae96b907" width="32%" alt="Extension screenshot 2" />
    <img src="https://github.com/user-attachments/assets/43b9e5d4-adec-4e0f-b9f7-7ce0fb0f8669" width="32%" alt="Extension screenshot 3" />
  </p>

</details>

  <strong>Take control of your Discord OAuth permissions.</strong>
</p>

Removes privacy-invasive OAuth scopes from Discord authorization requests before you approve them.

Version 3.0 is a complete rewrite of the popup, storage layer, and background worker. Also available as a Chrome extension.

## Installation

### Greasy Fork (Recommended)

Install Discord Privacy Rewrites directly through Greasy Fork.

<p align="center">
  <a href="https://greasyfork.org/en/scripts/610647-discord-privacy-rewrites">
    <strong>🛡 Install from Greasy Fork</strong>
  </a>
</p>

1. Install a compatible userscript manager:
   - [Tampermonkey](https://www.tampermonkey.net/)
   - [Violentmonkey](https://violentmonkey.github.io/)
2. Visit the [Discord Privacy Rewrites Greasy Fork page](https://greasyfork.org/en/scripts/610647-discord-privacy-rewrites).
3. Click **Install this script**.
4. Confirm the installation in your userscript manager.
5. Visit a Discord OAuth authorization page.

A **🛡 Scopes** button appears in the top-right corner.

For additional guidance, visit the [Greasy Fork post-install page](https://greasyfork.org/en/scripts/610647-discord-privacy-rewrites/post-install).

### Chrome / Chromium / Edge Extension

Prefer a browser extension instead of a userscript?

<p align="center">
  <a href="https://github.com/NanduBit/Discord-Privacy-Rewrites/archive/refs/heads/main.zip">
    <strong>⬇ Download Chrome Extension (ZIP)</strong>
  </a>
</p>

1. Download the [Extension ZIP](https://github.com/NanduBit/Discord-Privacy-Rewrites/archive/refs/heads/main.zip).
2. Extract the downloaded ZIP file.
3. Open `chrome://extensions`.
4. Enable **Developer mode**.
5. Click **Load unpacked**.
6. Select the extracted `Discord-Privacy-Rewrites-main` folder containing `manifest.json`.

The extension is now installed.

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
- Per-tab snapshots live in `chrome.storage.session`, which is cleared when the tab closes or the browser restarts.
- Storage is written only when the snapshot changes.
- Duplicate navigation events for the same URL are coalesced into one tab update.
- The popup builds its preference list once and only updates checkboxes afterward.
- Popup refreshes are debounced.

**Behavior changes**

- If every scope on a request is blocked, the extension leaves the request alone.
- Scope preferences from 2.x are migrated automatically.

## Usage

1. Open a Discord authorization link (`https://discord.com/oauth2/authorize?...`).
2. Open the extension popup or userscript panel.
3. Use **Default preferences** to choose which scopes to block by default.
4. Use **Currently requested** and **Removed** to adjust this one request.

For best results, de-authorize existing apps first, then re-authorize them with your preferred scopes.

## Features

- Automatically filters configured OAuth scopes.
- Interactive scope controls.
- Per-request scope adjustments.
- Customizable default preferences.
- Persistent preferences.
- Per-tab request history.
- No telemetry or external tracking.

## Permissions

**Chrome Extension**

- `tabs`: Reads Discord authorization tab URLs and updates them.
- `storage`: Stores preferences and per-tab snapshots.
- Host access to `discord.com` and its subdomains.

**Userscript**

- Runs on Discord authorization URL patterns.
- Uses `GM_getValue` and `GM_setValue` for preferences.
- Uses `unsafeWindow` to hook `history.pushState` for single-page navigations.

## Privacy

Everything runs locally in your browser.

- No telemetry.
- No external tracking requests.
- No remote preference storage.
- Preferences are stored locally or synced through your browser account.
- Per-request history is kept within browser session storage.

## Project structure

- `background.js`: Filtered tab listener and install-time migration.
- `lib/core.js`: Pure rewrite logic, shared by the popup and background worker.
- `lib/rewrite.js`: Applies rewrite plans to tabs and updates the badge.
- `lib/storage.js`: Preferences, per-tab snapshots, and v2 migration.
- `lib/scopes.js`: Scope list, groups, and risk markers.
- `popup.html`, `popup.css`, `popup.js`: Popup interface.
- `test/`: Node tests (`npm test`).

## Credits

* Made with ❤️ by [Nandu](https://github.com/nandubit)
* Successor to [discord-oauth-privacy-rewrites](https://github.com/shi-gg/discord-oauth-privacy-rewrites)

## License

* Distributed under the **MIT License**.
* See [LICENSE](LICENSE) for details.
