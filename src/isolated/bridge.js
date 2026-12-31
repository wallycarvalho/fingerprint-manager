// Fingerprint Manager isolated-world bridge.
//
// Relays detection events from the MAIN-world detector to the background
// worker. The page shares its window with the detector, so the per-page
// channel guards against cross-talk and casual spoofing, not against a page
// determined to evade detection. Payloads are JSON strings because strings
// behave the same in Chrome and Firefox across worlds.
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  if (!api?.runtime?.sendMessage) return;

  // postMessage only dispatches to 'message' listeners; the channel in the
  // payload is what separates this protocol from page chatter.
  const MESSAGE_EVENT = 'message';
  const KIND_HELLO = 'hello';
  const KIND_READY = 'ready';
  const KIND_SIGNAL = 'signal';

  const ANNOUNCE_INTERVAL_MS = 50;
  const ANNOUNCE_ATTEMPTS = 60; // roughly three seconds

  const PAGE_ORIGIN = window.location.origin;
  const TARGET_ORIGIN = PAGE_ORIGIN === 'null' ? '*' : PAGE_ORIGIN;
  const postMessage = window.postMessage.bind(window);

  const createChannel = () => {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  };

  const channel = createChannel();
  let announceTimer = 0;
  let announcementsLeft = ANNOUNCE_ATTEMPTS;

  const sendToBackground = (payload) => {
    try {
      const result = api.runtime.sendMessage(payload);
      // The background worker may be restarting, or the extension reloaded;
      // a failed relay must never surface as a page error.
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Extension context invalidated; nothing to relay to.
    }
  };

  const announce = () => {
    if (announcementsLeft <= 0) return;
    announcementsLeft -= 1;
    postMessage(JSON.stringify({ channel, kind: KIND_HELLO }), TARGET_ORIGIN);
  };

  const stopAnnouncing = () => {
    announcementsLeft = 0;
    if (announceTimer !== 0) {
      clearInterval(announceTimer);
      announceTimer = 0;
    }
  };

  const parseChannelMessage = (data) => {
    if (typeof data !== 'string') return null;
    try {
      const parsed = JSON.parse(data);
      if (parsed === null || typeof parsed !== 'object') return null;
      return parsed.channel === channel ? parsed : null;
    } catch {
      return null;
    }
  };

  window.addEventListener(MESSAGE_EVENT, (event) => {
    if (event.source !== window || event.origin !== PAGE_ORIGIN) return;
    const message = parseChannelMessage(event.data);
    if (message === null) return;
    if (message.kind === KIND_READY) {
      stopAnnouncing();
    } else if (message.kind === KIND_SIGNAL && typeof message.signal === 'string') {
      sendToBackground({ type: 'signal', signal: message.signal, count: message.count });
    }
  }, true);

  window.addEventListener('pagehide', stopAnnouncing, { once: true });

  announce();
  announceTimer = setInterval(() => {
    if (announcementsLeft <= 0) {
      stopAnnouncing();
      return;
    }
    announce();
  }, ANNOUNCE_INTERVAL_MS);
})();
