import test from 'node:test';
import assert from 'node:assert/strict';

import { MAX_HISTORY, hostFromUrl, sanitizeHistory, upsertHistory } from '../src/core/history.js';

test('hostFromUrl keeps http and https hosts only', () => {
  assert.equal(hostFromUrl('https://example.com/path?q=1'), 'example.com');
  assert.equal(hostFromUrl('http://sub.example.org:8080/'), 'sub.example.org');
  assert.equal(hostFromUrl('chrome://extensions'), '');
  assert.equal(hostFromUrl('about:blank'), '');
  assert.equal(hostFromUrl('file:///tmp/page.html'), '');
  assert.equal(hostFromUrl('data:text/html,hi'), '');
  assert.equal(hostFromUrl('not a url'), '');
  assert.equal(hostFromUrl(null), '');
  assert.equal(hostFromUrl(undefined), '');
});

test('sanitizeHistory drops malformed entries and keeps known fields', () => {
  const stored = [
    { host: 'a.example', signalCount: 2, score: 65, lastSeen: 10, extra: 'drop' },
    { host: '', signalCount: 1, score: 60, lastSeen: 5 },
    { host: 'b.example', signalCount: '3', score: 60, lastSeen: 5 },
    { host: 'c.example', signalCount: 1, score: 60, lastSeen: 'yesterday' },
    null,
    'junk',
  ];
  assert.deepEqual(sanitizeHistory(stored), [
    { host: 'a.example', signalCount: 2, score: 65, lastSeen: 10 },
  ]);
  assert.deepEqual(sanitizeHistory(undefined), []);
  assert.deepEqual(sanitizeHistory({}), []);
});

test('upsertHistory keeps one entry per site, newest first', () => {
  const first = { host: 'a.example', signalCount: 2, score: 65, lastSeen: 100 };
  const second = { host: 'b.example', signalCount: 1, score: 60, lastSeen: 200 };
  const revisit = { host: 'a.example', signalCount: 3, score: 95, lastSeen: 300 };

  const history = upsertHistory(upsertHistory([first], second), revisit);
  assert.deepEqual(history, [revisit, second]);
  assert.equal(history.length, 2);
});

test('upsertHistory does not mutate input and caps its length', () => {
  const original = [{ host: 'old.example', signalCount: 1, score: 60, lastSeen: 1 }];
  const snapshot = structuredClone(original);
  const updated = upsertHistory(original, {
    host: 'new.example',
    signalCount: 2,
    score: 70,
    lastSeen: 2,
  });
  assert.deepEqual(original, snapshot);
  assert.equal(updated.length, 2);

  let bounded = [];
  for (let index = 0; index < MAX_HISTORY + 10; index++) {
    bounded = upsertHistory(bounded, {
      host: `site-${index}.example`,
      signalCount: 1,
      score: 60,
      lastSeen: index,
    });
  }
  assert.equal(bounded.length, MAX_HISTORY);
  assert.equal(bounded[0].host, `site-${MAX_HISTORY + 9}.example`);
});
