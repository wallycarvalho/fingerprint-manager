// Detection catalogue. Each signal is a small, high-signal step on the way to
// a fingerprint. `weight` is the score added for the first `weightCap` calls;
// further calls still count for display but stop adding score, so a page that
// repeatedly reads a normal API (for example canvas export) cannot inflate
// its own score indefinitely.
//
// The popup shows `label`, `description`, `impact` and `severity`. The four
// high-weight signals are `high`; the weak, ordinary signals are `low`. Keep
// `description` plain-language: it is read by non-experts.
export const SIGNALS = {
  webgl: {
    label: 'Graphics card info',
    severity: 'high',
    weight: 35,
    weightCap: 1,
    description: 'The page asks which graphics card and driver you have. That narrows you down to a small group of devices.',
    impact: 'Device ID',
  },
  canvas: {
    label: 'Canvas readback',
    severity: 'high',
    weight: 30,
    weightCap: 1,
    description: 'The page draws hidden text and shapes, then reads the pixels back. Your screen and fonts make the result nearly unique.',
    impact: 'Device ID',
  },
  audio: {
    label: 'Audio processing',
    severity: 'high',
    weight: 30,
    weightCap: 1,
    description: 'The page processes a silent sound to measure tiny differences in your audio hardware.',
    impact: 'Device ID',
  },
  webrtc: {
    label: 'WebRTC local address',
    severity: 'high',
    weight: 25,
    weightCap: 1,
    description: 'The page tries to discover your local network address. This can hint at where you are and leak past a VPN.',
    impact: 'IP leak',
  },
  fonts: {
    label: 'Font probing',
    severity: 'low',
    weight: 3,
    weightCap: 5,
    description: 'The page measures text to guess which fonts are installed, a clue to your system and language.',
    impact: 'Device info',
  },
  hardware: {
    label: 'CPU and memory',
    severity: 'low',
    weight: 6,
    weightCap: 1,
    description: 'The page reads your CPU core count and approximate memory.',
    impact: 'Device info',
  },
  screen: {
    label: 'Screen dimensions',
    severity: 'low',
    weight: 3,
    weightCap: 1,
    description: 'The page reads your display size and colour depth.',
    impact: 'Device info',
  },
  timezone: {
    label: 'Time zone',
    severity: 'low',
    weight: 3,
    weightCap: 1,
    description: 'The page reads your time zone, which approximates where you are.',
    impact: 'Location',
  },
};

// A page must reach this score before the extension raises an alert.
export const SCORE_THRESHOLD = 60;

// Upper bound for the call counter shown in the popup.
export const MAX_COUNT = 999;
