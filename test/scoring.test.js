import test from 'node:test';
import assert from 'node:assert/strict';

import { MAX_COUNT, SCORE_THRESHOLD, SIGNALS } from '../src/core/signals.js';
import {
  classifyEvent,
  createTabState,
  recordEvent,
  recordEvents,
  scoreCounts,
  summarize,
} from '../src/core/scoring.js';

const summaryOf = (events) => summarize(recordEvents(createTabState(), events));

test('empty page has no signals, no score, no alert', () => {
  const summary = summarize(createTabState());
  assert.deepEqual(summary, {
    score: 0,
    threshold: SCORE_THRESHOLD,
    alert: false,
    signalCount: 0,
    signals: [],
  });
  assert.equal(summarize(undefined).score, 0);
});

test('classifyEvent rejects malformed payloads', () => {
  const invalid = [
    null,
    undefined,
    'canvas',
    42,
    [],
    {},
    { signal: 'unknown' },
    { signal: 'toString' },
    { signal: '__proto__' },
    { signal: 123 },
    { signal: 'canvas', count: 0 },
    { signal: 'canvas', count: -1 },
    { signal: 'canvas', count: 1.5 },
    { signal: 'canvas', count: '2' },
    { signal: 'canvas', count: Number.NaN },
  ];
  for (const raw of invalid) {
    assert.equal(classifyEvent(raw), null, `expected null for ${JSON.stringify(raw)}`);
  }
});

test('classifyEvent accepts known signals and defaults count to 1', () => {
  assert.deepEqual(classifyEvent({ signal: 'canvas' }), { signal: 'canvas', count: 1 });
  assert.deepEqual(classifyEvent({ signal: 'webgl', count: 3 }), { signal: 'webgl', count: 3 });
  assert.deepEqual(classifyEvent({ signal: 'fonts', count: MAX_COUNT + 50 }), {
    signal: 'fonts',
    count: MAX_COUNT,
  });
});

test('recordEvent dedupes repeated calls into one per-signal count', () => {
  const events = [
    { signal: 'canvas' },
    { signal: 'canvas' },
    { signal: 'webgl', count: 2 },
    { signal: 'not-a-signal' },
    null,
  ];
  const state = recordEvents(createTabState(), events);
  assert.deepEqual(state.counts, { canvas: 2, webgl: 2 });
});

test('recordEvent is immutable and ignores invalid events by identity', () => {
  const initial = createTabState();
  const next = recordEvent(initial, { signal: 'audio' });
  assert.deepEqual(initial.counts, {});
  assert.deepEqual(next.counts, { audio: 1 });
  assert.equal(recordEvent(next, { signal: 'audio', count: 0 }), next);
  assert.equal(recordEvent(next, { signal: 'bogus' }), next);
});

test('call counts are capped at MAX_COUNT per signal', () => {
  const state = recordEvents(createTabState(), [
    { signal: 'fonts', count: 999 },
    { signal: 'fonts', count: 5 },
  ]);
  assert.equal(state.counts.fonts, MAX_COUNT);
  assert.equal(scoreCounts({ canvas: MAX_COUNT }), SIGNALS.canvas.weight);
});

test('score is weighted and capped per signal so repeated reads cannot inflate it', () => {
  const tenCanvas = summaryOf([{ signal: 'canvas' }]);
  const thousandCanvas = summaryOf([{ signal: 'canvas', count: 1000 }]);
  assert.equal(tenCanvas.score, SIGNALS.canvas.weight);
  assert.equal(thousandCanvas.score, SIGNALS.canvas.weight);

  // Fonts are cheap per call but cap after five calls.
  assert.equal(scoreCounts({ fonts: 1 }), 3);
  assert.equal(scoreCounts({ fonts: 5 }), 15);
  assert.equal(scoreCounts({ fonts: 500 }), 15);
});

test('threshold is inclusive and low-level activity stays below it', () => {
  // Canvas + audio lands exactly on the threshold.
  const boundary = summaryOf([{ signal: 'canvas' }, { signal: 'audio' }]);
  assert.equal(boundary.score, SCORE_THRESHOLD);
  assert.equal(boundary.alert, true);

  // Canvas readback alone is a normal app: score 30, no alert.
  const canvasApp = summaryOf([{ signal: 'canvas' }, { signal: 'canvas' }, { signal: 'canvas' }]);
  assert.equal(canvasApp.score, 30);
  assert.equal(canvasApp.alert, false);

  // Font probing, hardware, screen and timezone together stay under threshold.
  const probing = summaryOf([
    { signal: 'fonts', count: 50 },
    { signal: 'hardware' },
    { signal: 'screen' },
    { signal: 'timezone' },
  ]);
  assert.equal(probing.score, 15 + 6 + 3 + 3);
  assert.equal(probing.alert, false);
  assert.equal(probing.signalCount, 4);
});

test('canvas + WebGL renderer read triggers an alert with 2 signals', () => {
  const summary = summaryOf([
    { signal: 'canvas' },
    { signal: 'canvas' },
    { signal: 'webgl' },
    { signal: 'webgl' },
    { signal: 'fonts', count: 50 },
  ]);
  assert.equal(summary.score, 30 + 35 + 15);
  assert.equal(summary.alert, true);
  assert.equal(summary.signalCount, 3);
  assert.deepEqual(
    summary.signals.map((signal) => signal.id),
    ['webgl', 'canvas', 'fonts'],
  );
  assert.equal(summary.signals[1].count, 2);
  assert.equal(summary.signals[1].label, SIGNALS.canvas.label);
  assert.equal(summary.signals[1].description, SIGNALS.canvas.description);
  assert.equal(summary.signals[1].impact, SIGNALS.canvas.impact);
  assert.equal(summary.signals[1].severity, 'high');
  assert.equal(summary.signals[2].severity, 'low');
});

test('scoreCounts ignores unknown keys and non-numeric values', () => {
  assert.equal(scoreCounts({ canvas: 1, mystery: 100, webgl: Number.NaN }), 30);
});
