# Discord Privacy Rewrites

<p align="center">
  <img src="https://github.com/user-attachments/assets/9b040f68-9bb5-4b5a-a197-43040d182b13" width="32%" alt="Extension screenshot 1" />
  <img src="https://github.com/user-attachments/assets/6bdb7c67-fd6c-4bf8-a500-450eae96b907" width="32%" alt="Extension screenshot 2" />
  <img src="https://github.com/user-attachments/assets/43b9e5d4-adec-4e0f-b9f7-7ce0fb0f8669" width="32%" alt="Extension screenshot 3" />
</p>

<p align="center">
  <strong>Take control of your Discord OAuth permissions.</strong>
</p>

Removes privacy-invasive OAuth scopes from Discord authorization requests before you approve them.

Version 3.0 is a complete rewrite of the popup, storage layer, and background worker. Also available as a Tampermonkey userscript.

## Download

<p align="center">
  <a href="https://github.com/NanduBit/Discord-Privacy-Rewrites/archive/refs/heads/main.zip">
    <strong>⬇ Download Extension (ZIP)</strong>
  </a>
</p>

Download the latest source directly from the repository.

## Installation (Chrome / Chromium / Edge)

1. Download the [Extension ZIP](https://github.com/NanduBit/Discord-Privacy-Rewrites/archive/refs/heads/main.zip).
2. Extract the downloaded ZIP file.
3. Open `chrome://extensions` in your browser.
4. Enable **Developer mode**.
5. Click **Load unpacked**.
6. Select the extracted `Discord-Privacy-Rewrites-main` folder (the folder containing `manifest.json`).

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
2. Open the extension popup.
3. Use **Default preferences** to choose which scopes to block by default.
4. Use **Currently requested** and **Removed** to adjust this one request.

For best results, de-authorize existing apps first, then re-authorize them with your preferred scopes.

## Tampermonkey userscript

The userscript provides the same functionality without installing the browser extension.

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open the `.user.js` file in your browser.
3. Confirm the installation prompt.
4. Visit a Discord authorization page.

A **🛡 Scopes** button appears in the top-right corner.

The userscript runs at `document-start`, so it can rewrite scopes before Discord's page renders. Preferences are stored in the userscript manager's storage and apply across Discord tabs.

## Permissions

**Extension**

- `tabs`: Reads Discord authorization tab URLs and updates them.
- `storage`: Stores preferences and per-tab snapshots.
- Host access to `discord.com` and its subdomains.

**Userscript**

- Runs only on Discord authorization URL patterns.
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

Made with ❤️ by [Nandu](https://github.com/nandubit) ([@nandubit](https://github.com/nandubit)).

## License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for details.
