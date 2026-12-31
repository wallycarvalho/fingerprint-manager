# Fingerprint Manager

A small, dependency-free WebExtension (Manifest V3) for Chrome, Edge and Firefox. It detects attempted browser fingerprinting on web pages, alerts you with a toolbar badge and popup, and lists each issue in plain language with its severity and what it could reveal.

It is **detection only**. It does not block, spoof, or modify page APIs, and it makes **zero network requests** and **zero telemetry**. Everything it records stays in your browser's local extension storage.

- Version: 0.1.0
- Chrome / Edge: 111+
- Firefox: 140+ (desktop), 142+ (Android)
- Permissions: `storage`, host access to `http://*/*` and `https://*/*` (needed for the detector to run on web pages)

## What it detects

Signals are weighted and a page must cross a threshold (60 points) before an alert is raised, so ordinary canvas apps do not false-positive. The popup always shows the current score.

The detector runs in every frame, so fingerprinting inside embedded iframes is also reported.

The popup lists each detected issue with a plain-language description, a severity chip (an explicit `severity` field on each signal), and a one-word impact (what it could reveal).

| Issue | Severity | Weight (capped calls) | Impact |
| --- | --- | --- | --- |
| Graphics card info (WebGL) | high | 35 (×1) | Device ID |
| Canvas readback | high | 30 (×1) | Device ID |
| Audio processing | high | 30 (×1) | Device ID |
| WebRTC local address | high | 25 (×1) | IP leak |
| CPU and memory | low | 6 (×1) | Device info |
| Font probing | low | 3 (×5) | Device info |
| Screen dimensions | low | 3 (×1) | Device info |
| Time zone | low | 3 (×1) | Location |

## Privacy statement

- No network requests, no analytics, no telemetry, no remote code.
- No data leaves your device. Per-tab counts live in `storage.session` (cleared when the browser closes or the tab navigates); the per-site history lives in `storage.local` on this device only.
- No `innerHTML` with page-derived data, no `eval`, no remote resources.
- The extension never stores or transmits the values a page reads. It records only signal names, call counts, and the hostname of the page.

## Install (unpacked, for testing)

First build the extension:

```sh
npm run build
```

This writes `dist/chrome` and `dist/firefox` with the shared source, the right manifest, and generated icons.

### Chrome / Edge (111+)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select `dist/chrome`.
4. Visit a site and click the toolbar icon to open the popup.

### Firefox (140+)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `dist/firefox/manifest.json`.

The Firefox build uses an event page (`background.scripts` with `"type": "module"`), because Firefox does not run MV3 service workers. Both builds declare the detector in the MAIN world at `document_start`, which needs Chrome/Edge 111+ and Firefox 128+. Firefox 140+ (desktop) and 142+ (Android) are required for the manifest `data_collection_permissions` field used at store submission.

## Publishing

Package each target as a zip for the store listing:

```sh
npm run build
npm run package   # writes dist/fingerprint-manager-chrome.zip and dist/fingerprint-manager-firefox.zip
```

Required assets outside the zip: a 128x128 store icon (the built `icons/icon-128.png` works, ideally on a transparent 96x96 artwork area) and at least one screenshot at 1280x800 or 640x400.

### Chrome Web Store (and Edge Add-ons)

1. Register a Chrome Web Store developer account at https://chrome.google.com/webstore/devconsole (one-time US$5 fee, 2-Step Verification on the Google account). Edge uses the same package at https://partner.microsoft.com/dashboard/microsoftedge/overview with a free Partner Center account.
2. In the dashboard click **Add new item** and upload `dist/fingerprint-manager-chrome.zip`.
3. **Store listing**: title, short summary, detailed description, category **Privacy & Security**, language, the 128x128 icon and at least one screenshot.
4. **Privacy** tab:
   - Single purpose: "Detects attempted browser fingerprinting on web pages and tells the user which device information a page tried to read."
   - Permission justification: `storage` - stores per-tab signal counts and the local per-site history; host permissions `http://*/*` and `https://*/*` - the detector must run on every web page to observe fingerprinting API calls.
   - Data use: state that the extension does not collect or transmit user data; no remote code, no third-party services.
   - Privacy policy: the extension handles no user data, so a policy URL is optional, but publishing one (the **Privacy statement** section, on a GitHub Pages/raw URL) avoids review delays.
5. **Distribution**: Public (or Unlisted for a soft launch), regions.
6. **Submit for review**. Chrome review typically takes a few days; you can choose automatic publish or hold for manual publish within 30 days.

### Firefox Add-ons (AMO)

1. Sign in at https://addons.mozilla.org/developers/ and choose **Submit a New Add-on** -> **On this site** (listed).
2. Upload `dist/fingerprint-manager-firefox.zip`. The manifest already sets:
   - `browser_specific_settings.gecko.id` = `fingerprint-manager@example.local` (replace with your own ID before submitting, e.g. `fingerprint-manager@yourdomain.com`),
   - `strict_min_version: 140.0` (desktop) and `gecko_android.strict_min_version: 142.0`,
   - `data_collection_permissions.required: ["none"]`.
3. When asked whether you need to submit source code, choose **No** - the zip contains readable, unminified JavaScript that runs as-is (no build step in the shipped files). If AMO asks for a reproducible build, zip the repository (excluding `dist/` and `.git/`) and reference `build.mjs`.
4. Listing: name, summary, description, category **Privacy & Security**, the 128x128 icon, at least one screenshot at 1280x800 (or 720x480 / 960x640 for Firefox), and the license (pick one in the repo, e.g. MIT).
5. Submit for review. Human review for a first submission usually takes 1-3 days.

Before uploading either store, verify the package:

```sh
unzip -l dist/fingerprint-manager-chrome.zip     # manifest.json must be at the zip root
npx web-ext lint --source-dir dist/firefox       # should report 0 errors / 0 warnings
```

### Before each release

- Bump `version` in `src/manifests/chrome.json` and `src/manifests/firefox.json` together (the popup and the tests read the manifest).
- Keep `description` at 132 characters or fewer (a test enforces this; Chrome Web Store rejects longer descriptions).
- Run `npm test`, `npm run lint`, `npm run build`, `npm run package`.
- Reload the unpacked build in both browsers and check the popup on a test page such as `https://browserleaks.com/canvas`.

## License

MIT. See [LICENSE](LICENSE).

## Development

```sh
npm run build     # build dist/chrome and dist/firefox
npm run package   # zip each target in dist/ for the stores (run build first)
npm test          # node --test, no browser required
npm run lint      # syntax check + forbidden-API scan
```

There are no npm dependencies and no bundler. Source is plain ES modules in `src/`:

- `src/core/` — pure logic: signal catalogue, scoring, history.
- `src/main-world/detector.js` — MAIN-world hooks. Classic script (manifest content scripts cannot import modules); patches are `toString()`-clean and fail silent.
- `src/isolated/bridge.js` — relay from the detector to the background worker using JSON messages and a per-page random channel.
- `src/background.js` — per-tab aggregation, badge, history.
- `src/popup/` — popup UI.
- `src/manifests/` — per-browser manifests.

## How detection works

1. The detector wraps selected APIs in the page's MAIN world and posts a JSON message when one is called.
2. The isolated bridge validates the message against a random per-page channel and forwards it to the background worker.
3. The background worker folds it into the tab's counts with the pure scoring logic, updates the toolbar badge when the threshold is reached, and records the site in local history.
4. Navigating the tab resets its counts.

The detector is visible to the page by design (MAIN world has no isolation) and is best-effort detection, not a sandbox. The extension never changes what an API returns.

### Threat model and limits

- **A page can spoof itself.** The detector and the isolated bridge share the page window, so the per-page channel only stops cross-talk and casual spoofing. A page script that reads the channel from the early handshake could emit fake signals - which only affects that page's own badge, popup and history entry. It cannot read data back, affect other tabs, or reach the extension's storage.
- **The detector is detectable.** A page can check wrapped functions to learn that an extension is installed. This is an observer-effect limitation of MAIN-world hooks.
- **A signal still in flight from a document replaced by navigation is dropped** instead of being attributed to the new page.
