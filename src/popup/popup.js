import { summarize } from '../core/scoring.js';
import { hostFromUrl, sanitizeHistory } from '../core/history.js';
import { HISTORY_KEY, TABS_KEY } from '../core/storage-keys.js';

const api = globalThis.browser ?? globalThis.chrome;

const HISTORY_SHOWN = 8;

const $ = (id) => document.getElementById(id);

// All page-derived strings go through textContent, never HTML parsing.
const appendText = (parent, tagName, text, className) => {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
};

const formatLastSeen = (timestamp) => {
  const elapsedMinutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (elapsedMinutes < 1) return 'just now';
  if (elapsedMinutes < 60) return `${elapsedMinutes} min ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours} h ago`;
  return `${Math.floor(elapsedHours / 24)} d ago`;
};

const renderSummary = (summary) => {
  $('score-value').textContent = String(summary.score);
  $('score-max').textContent = `/ ${summary.threshold}`;
  $('verdict').textContent = summary.alert
    ? `This page tried to identify your device: ${summary.signalCount} signals`
    : summary.signalCount > 0
      ? 'Some device info was read, but not enough to identify you'
      : 'Nothing suspicious detected on this page';

  const list = $('signal-list');
  list.replaceChildren();
  for (const signal of summary.signals) {
    const item = document.createElement('li');
    item.className = `signal signal--${signal.severity}`;

    const head = appendText(item, 'div', '', 'signal__head');
    appendText(head, 'span', signal.label, 'signal__label');
    appendText(head, 'span', signal.severity, `chip chip--${signal.severity}`);

    appendText(item, 'div', signal.description, 'signal__description');

    const meta = appendText(item, 'div', '', 'signal__meta');
    appendText(meta, 'span', signal.impact, 'chip chip--impact');
    appendText(
      meta,
      'span',
      `Read ${signal.count} time${signal.count === 1 ? '' : 's'}`,
      'signal__count',
    );

    list.append(item);
  }

  $('signals-section').hidden = summary.signalCount === 0;
  $('signals-empty').hidden = summary.signalCount > 0;
  $('below-threshold').hidden = summary.alert || summary.signalCount === 0;
};

const renderHistory = (entries) => {
  const list = $('history-list');
  list.replaceChildren();
  if (entries.length === 0) {
    appendText(list, 'li', 'No sites with alerts yet.', 'history__empty');
    return;
  }
  for (const entry of entries.slice(0, HISTORY_SHOWN)) {
    const item = document.createElement('li');
    item.className = 'history__item';
    appendText(item, 'span', entry.host, 'history__host');
    appendText(
      item,
      'span',
      `${entry.signalCount} signals · ${formatLastSeen(entry.lastSeen)}`,
      'history__meta',
    );
    list.append(item);
  }
};

const loadTabState = async () => {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const session = await api.storage.session.get(TABS_KEY);
  return { tab, state: session[TABS_KEY]?.[tab?.id] };
};

const main = async () => {
  const { tab, state } = await loadTabState();
  const summary = summarize(state);
  $('site-label').textContent = state?.host || hostFromUrl(tab?.url) || 'Not a web page';
  renderSummary(summary);

  const local = await api.storage.local.get(HISTORY_KEY);
  renderHistory(sanitizeHistory(local[HISTORY_KEY]));
};

main().catch((error) => {
  console.error('Fingerprint Manager popup error:', error);
  $('verdict').textContent = 'Could not read page data.';
});
