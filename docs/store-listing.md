# Store listing copy

Ready-to-paste text for the Chrome Web Store, Edge Add-ons, and Firefox Add-ons (AMO).

| Field | Limit | Value |
| --- | --- | --- |
| Title (Chrome) | 75 chars | `Fingerprint Manager` (18) |
| Title (AMO) | 50 chars | `Fingerprint Manager` (18) |
| Short summary (both) | 132 chars (Chrome manifest), 250 (AMO) | see below (124) |
| Full description (Chrome) | 16,000 chars | see below (~2,900) |
| Full description (AMO) | ~15,000 chars | same text; AMO accepts plain text and basic Markdown |

## Title

**Fingerprint Manager**

## Short summary (Chrome manifest description, 124 chars)

> Detects attempted browser fingerprinting and explains what a page tried to read. Detection only; no data leaves your device.

## Full description

Fingerprint Manager watches for the tricks websites use to fingerprint your browser and tells you about them in plain language.

Your browser exposes small details that, taken together, can identify you even without cookies: which graphics card you have, what your screen looks like, which fonts are installed. Fingerprinting scripts read those details and combine them into a "fingerprint". Fingerprint Manager detects the attempt, shows which details were read, and explains what each one could reveal.

It is a detective, not a blocker. It never modifies what a page receives and never blocks content. It reports what the page asked for so you can decide how to respond.

WHAT IT SHOWS YOU

Each time you open the popup on a page, you see:

- A score out of 60 for the page. When it reaches the alert threshold, the toolbar badge shows a number and the page is flagged.
- A list of issues found on that page, each with a plain-language description of what the page did.
- A severity label (high or low) and a one-word impact: Device ID, IP leak, Device info, or Location.
- How many times the page called each signal.
- Recent alerts, stored on your device, so you can remember which sites have tried before.

WHAT IT DETECTS

- Graphics card info (WebGL)
- Canvas readback (toDataURL, getImageData, OffscreenCanvas)
- Audio processing (OfflineAudioContext)
- WebRTC local address discovery
- CPU and memory limits (hardwareConcurrency, deviceMemory)
- Font probing
- Screen dimensions
- Time zone

The detector runs in every frame, so fingerprinting scripts inside embedded iframes are reported too.

PRIVACY

- No network requests. No analytics. No telemetry. No remote code.
- Everything it records stays in your browser: per-tab counts are cleared when the tab navigates or the browser closes, and the per-site history is stored locally on your device.
- It never stores or transmits the values a page reads. Only signal names, call counts, and the page's hostname.
- No account, no sign-in, no cloud.

PERMISSIONS

- "Read and change data on sites you visit" (host access): needed so the detector can run on web pages and observe fingerprinting API calls.
- "Storage": stores per-tab signal counts and the local per-site alert history.

LIMITS

- Detection only. The extension does not block fingerprinting; combine it with a blocker if you want blocking.
- The detector is visible to pages and can be spoofed by a page itself, which only affects that page's own report.
- Fingerprinting scripts can be obfuscated; detection is best-effort, not a guarantee.

OPEN SOURCE

Fingerprint Manager is free and open source under the MIT License. Source code, issue tracker, and build instructions are on the project repository.

Version 0.1.0
