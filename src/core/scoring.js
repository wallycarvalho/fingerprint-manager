import { MAX_COUNT, SCORE_THRESHOLD, SIGNALS } from './signals.js';

export function createTabState(host = '') {
  return { host, counts: {}, lastSeen: 0 };
}

// Validates one message from the page bridge. Returns null for anything that
// is not a known signal with a positive integer call count.
export function classifyEvent(raw) {
  if (raw === null || typeof raw !== 'object') return null;
  const { signal } = raw;
  if (typeof signal !== 'string' || !Object.hasOwn(SIGNALS, signal)) return null;
  const count = raw.count === undefined ? 1 : raw.count;
  if (!Number.isInteger(count) || count < 1) return null;
  return { signal, count: Math.min(count, MAX_COUNT) };
}

// Pure and immutable: returns the same state object when the event is invalid
// or its count is already at the cap (so callers can skip redundant writes).
export function recordEvent(state, rawEvent) {
  const event = classifyEvent(rawEvent);
  if (event === null) return state;
  const previous = state.counts[event.signal] ?? 0;
  const next = Math.min(MAX_COUNT, previous + event.count);
  if (next === previous) return state;
  return { ...state, counts: { ...state.counts, [event.signal]: next } };
}

export function recordEvents(state, rawEvents) {
  return rawEvents.reduce(recordEvent, state);
}

export function scoreFor(signal, count) {
  const { weight, weightCap } = SIGNALS[signal];
  return weight * Math.min(Math.max(0, count), weightCap);
}

export function scoreCounts(counts) {
  return Object.entries(counts).reduce((total, [signal, count]) => {
    if (!Object.hasOwn(SIGNALS, signal) || !Number.isFinite(count)) return total;
    return total + scoreFor(signal, count);
  }, 0);
}

export function summarize(state) {
  const counts = state?.counts ?? {};
  const signals = Object.entries(counts)
    .filter(([signal]) => Object.hasOwn(SIGNALS, signal))
    .map(([signal, count]) => ({
      id: signal,
      label: SIGNALS[signal].label,
      description: SIGNALS[signal].description,
      impact: SIGNALS[signal].impact,
      severity: SIGNALS[signal].severity,
      weight: SIGNALS[signal].weight,
      count,
    }))
    .sort((a, b) => b.weight - a.weight);
  const score = scoreCounts(counts);
  return {
    score,
    threshold: SCORE_THRESHOLD,
    alert: score >= SCORE_THRESHOLD,
    signalCount: signals.length,
    signals,
  };
}
