// Fingerprint Manager MAIN-world detector.
//
// Declared as a content script at document_start with world: "MAIN", so it
// runs in the page's own JavaScript world: no extension APIs, and the page
// can read or tamper with it. Detection here is advisory, not a sandbox. The
// detector only observes calls; it never blocks, spoofs, or changes results.
//
// Manifest content scripts are classic scripts and cannot import ES modules,
// so the message names shared with src/isolated/bridge.js are repeated inline.
// All cross-world messages are JSON strings because Firefox does not hand
// page objects to content scripts.
(() => {
  'use strict';

  // postMessage only dispatches to 'message' listeners; the channel in the
  // payload is what separates this protocol from page chatter.
  const MESSAGE_EVENT = 'message';
  const KIND_HELLO = 'hello';
  const KIND_READY = 'ready';
  const KIND_SIGNAL = 'signal';
  const CHANNEL_PATTERN = /^[0-9a-f]{32}$/;

  const PAGE_ORIGIN = window.location.origin;
  const TARGET_ORIGIN = PAGE_ORIGIN === 'null' ? '*' : PAGE_ORIGIN;
  const FLUSH_DELAY_MS = 100;
  const MAX_EARLY_EVENTS = 16;

  // Captured before any page script runs, so later monkey-patching cannot
  // silence the detector.
  const postMessage = window.postMessage.bind(window);
  const schedule = window.setTimeout.bind(window);

  let channel = null;
  const early = [];
  const pending = new Map();
  let flushTimer = 0;

  const post = (payload) => {
    try {
      postMessage(JSON.stringify(payload), TARGET_ORIGIN);
    } catch {
      // A page that breaks postMessage must not break itself further.
    }
  };

  const flush = () => {
    flushTimer = 0;
    if (channel === null) return;
    for (const [signal, count] of pending) {
      post({ channel, kind: KIND_SIGNAL, signal, count });
    }
    pending.clear();
  };

  const report = (signal) => {
    if (channel === null) {
      if (early.length < MAX_EARLY_EVENTS) early.push(signal);
      return;
    }
    pending.set(signal, (pending.get(signal) ?? 0) + 1);
    if (flushTimer === 0) flushTimer = schedule(flush, FLUSH_DELAY_MS);
  };

  const isHello = (data) =>
    data !== null &&
    typeof data === 'object' &&
    data.kind === KIND_HELLO &&
    typeof data.channel === 'string' &&
    CHANNEL_PATTERN.test(data.channel);

  window.addEventListener(MESSAGE_EVENT, (event) => {
    if (event.source !== window || event.origin !== PAGE_ORIGIN) return;
    if (typeof event.data !== 'string') return;
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!isHello(data)) return;
    if (channel !== null && data.channel !== channel) return;
    if (channel === null) {
      channel = data.channel;
      for (const signal of early.splice(0)) pending.set(signal, (pending.get(signal) ?? 0) + 1);
    }
    if (pending.size > 0) flush();
    post({ channel, kind: KIND_READY });
  }, true);

  // Patched functions must look native to toString(), or the detector itself
  // becomes an easy fingerprinting signal.
  const masked = new WeakMap();

  const maskFunction = (wrapper, original) => {
    masked.set(wrapper, original);
    try {
      Object.defineProperty(wrapper, 'name', { value: original.name, configurable: true });
      Object.defineProperty(wrapper, 'length', { value: original.length, configurable: true });
    } catch {
      // Non-configurable name or length: masking is best-effort.
    }
    return wrapper;
  };

  const installSourceMask = () => {
    const original = Function.prototype.toString;
    const wrapper = maskFunction(function toString() {
      return original.call(masked.get(this) ?? this);
    }, original);
    Object.defineProperty(Function.prototype, 'toString', {
      value: wrapper,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  };

  const patchMethod = (target, key, hook) => {
    if (target === undefined || target === null) return;
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (!descriptor || !descriptor.configurable || typeof descriptor.value !== 'function') return;
    const original = descriptor.value;
    const wrapper = maskFunction(function (...args) {
      try {
        hook(this, args);
      } catch {
        // Detection must never break the page.
      }
      return original.apply(this, args);
    }, original);
    try {
      Object.defineProperty(target, key, {
        value: wrapper,
        writable: descriptor.writable,
        enumerable: descriptor.enumerable,
        configurable: true,
      });
    } catch {
      // Locked down by the browser; skip this API.
    }
  };

  const patchGetter = (target, key, signal) => {
    if (target === undefined || target === null) return;
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (!descriptor || !descriptor.configurable || typeof descriptor.get !== 'function') return;
    const original = descriptor.get;
    const wrapper = maskFunction(function () {
      report(signal);
      return original.call(this);
    }, original);
    try {
      Object.defineProperty(target, key, {
        get: wrapper,
        set: descriptor.set,
        enumerable: descriptor.enumerable,
        configurable: true,
      });
    } catch {
      // Leave the accessor untouched.
    }
  };

  const installCanvas = () => {
    // A zero-size canvas has no pixels to read back and cannot fingerprint.
    // The receiver is a canvas element, an OffscreenCanvas, or a rendering
    // context whose `.canvas` is one.
    const recordReadback = (receiver) => {
      const canvas = receiver?.canvas ?? receiver;
      if (canvas && canvas.width > 0 && canvas.height > 0) report('canvas');
    };
    patchMethod(globalThis.HTMLCanvasElement?.prototype, 'toDataURL', recordReadback);
    patchMethod(globalThis.CanvasRenderingContext2D?.prototype, 'getImageData', recordReadback);
    patchMethod(globalThis.OffscreenCanvas?.prototype, 'convertToBlob', recordReadback);
    patchMethod(globalThis.OffscreenCanvasRenderingContext2D?.prototype, 'getImageData', recordReadback);
  };

  const installWebGL = () => {
    // Constants from the WEBGL_debug_renderer_info extension.
    const UNMASKED_VENDOR_WEBGL = 0x9245;
    const UNMASKED_RENDERER_WEBGL = 0x9246;
    const recordRenderer = (context, args) => {
      if (args[0] === UNMASKED_VENDOR_WEBGL || args[0] === UNMASKED_RENDERER_WEBGL) report('webgl');
    };
    patchMethod(globalThis.WebGLRenderingContext?.prototype, 'getParameter', recordRenderer);
    patchMethod(globalThis.WebGL2RenderingContext?.prototype, 'getParameter', recordRenderer);
  };

  const installAudio = () => {
    const recordAudio = () => report('audio');
    patchMethod(globalThis.OfflineAudioContext?.prototype, 'startRendering', recordAudio);
  };

  const installFonts = () => {
    const recordFonts = () => report('fonts');
    patchMethod(globalThis.CanvasRenderingContext2D?.prototype, 'measureText', recordFonts);
    patchMethod(globalThis.OffscreenCanvasRenderingContext2D?.prototype, 'measureText', recordFonts);
    patchMethod(globalThis.FontFaceSet?.prototype, 'check', recordFonts);
  };

  const installHardware = () => {
    patchGetter(globalThis.Navigator?.prototype, 'hardwareConcurrency', 'hardware');
    patchGetter(globalThis.Navigator?.prototype, 'deviceMemory', 'hardware');
  };

  const installScreen = () => {
    for (const key of ['width', 'height', 'colorDepth']) {
      patchGetter(globalThis.Screen?.prototype, key, 'screen');
    }
  };

  const installTimezone = () => {
    patchMethod(globalThis.Intl?.DateTimeFormat?.prototype, 'resolvedOptions', () => report('timezone'));
  };

  const installWebRTC = () => {
    const Original = globalThis.RTCPeerConnection;
    if (typeof Original !== 'function') return;
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'RTCPeerConnection');
    if (!descriptor || !descriptor.configurable) return;
    // A Proxy keeps the native toString, name, prototype and static members.
    const Wrapped = new Proxy(Original, {
      construct(target, args, newTarget) {
        const connection = Reflect.construct(target, args, newTarget);
        try {
          connection.addEventListener('icecandidate', (event) => {
            const candidate = event.candidate?.candidate;
            // Relay candidates come from a TURN server and reveal nothing local;
            // host and server-reflexive candidates carry addresses.
            if (typeof candidate === 'string' && !candidate.includes('typ relay')) report('webrtc');
          });
        } catch {
          // Ignore connections that do not behave like an RTCPeerConnection.
        }
        return connection;
      },
    });
    masked.set(Wrapped, Original); // Keep toString() reporting the native function.
    try {
      Object.defineProperty(globalThis, 'RTCPeerConnection', {
        value: Wrapped,
        writable: descriptor.writable,
        configurable: true,
        enumerable: descriptor.enumerable,
      });
    } catch {
      // Global is locked down; skip.
    }
  };

  const install = (step) => {
    try {
      step();
    } catch {
      // Feature detection failed or the browser locked the API; fail silent.
    }
  };

  install(installSourceMask);
  install(installCanvas);
  install(installWebGL);
  install(installAudio);
  install(installFonts);
  install(installHardware);
  install(installScreen);
  install(installTimezone);
  install(installWebRTC);
})();
