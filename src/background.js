// Fingerprint Manager background worker (Chrome service worker, Firefox event
// page). Aggregates per-tab signal counts, drives the toolbar badge, and keeps
// a short per-site history in local storage. All data stays in this browser.
import { createTabState, recordEvent, summarize } from './core/scoring.js';
import { hostFromUrl, sanitizeHistory, upsertHistory } from './core/history.js';
import { HISTORY_KEY, TABS_KEY } from './core/storage-keys.js';

const api = globalThis.browser ?? globalThis.chrome;

const ALERT_COLOR = '#b3261e';

let tabStates = {};
// Document ids per tab and frame whose signals are currently counted, and the
// ids of documents replaced by the last navigation. Signals still in flight
// from a stale document are dropped instead of being attributed to the new
// site. Keys are "tabId:frameId".
let tabDocuments = {};
let staleDocuments = {};

const documentKey = (tabId, frameId) => `${tabId}:${frameId}`;

// Removes and returns every document entry belonging to a tab.
const takeTabDocuments = (map, tabId) => {
  const prefix = `${tabId}:`;
  const taken = {};
  const rest = {};
  for (const [key, value] of Object.entries(map)) {
    if (key.startsWith(prefix)) taken[key] = value;
    else rest[key] = value;
  }
  return [taken, rest];
};
let history = [];
let loaded = null;

// Message handling is serialised so concurrent signals and navigation resets
// cannot overwrite each other's storage writes.
let queue = Promise.resolve();

const enqueue = (task) => {
  queue = queue.then(task).catch((error) => {
    console.error('Fingerprint Manager background error:', error);
  });
  return queue;
};

const load = () => {
  loaded ??= (async () => {
    const session = await api.storage.session.get(TABS_KEY);
    tabStates = session[TABS_KEY] ?? {};
    const local = await api.storage.local.get(HISTORY_KEY);
    history = sanitizeHistory(local[HISTORY_KEY]);
  })().catch((error) => {
    loaded = null; // Never cache a rejected load; retry on the next event.
    throw error;
  });
  return loaded;
};

const saveTabStates = () => api.storage.session.set({ [TABS_KEY]: tabStates });
const saveHistory = () => api.storage.local.set({ [HISTORY_KEY]: history });

const setBadge = async (tabId, summary) => {
  const text = summary.alert ? String(summary.signalCount) : '';
  await api.action.setBadgeText({ tabId, text });
  await api.action.setTitle({
    tabId,
    title: summary.alert
      ? `Fingerprint Manager: ${summary.signalCount} signals, score ${summary.score}`
      : 'Fingerprint Manager',
  });
};

const recordSite = async (host, summary) => {
  if (host === '') return;
  history = upsertHistory(history, {
    host,
    signalCount: summary.signalCount,
    score: summary.score,
    lastSeen: Date.now(),
  });
  await saveHistory();
};

const handleSignal = async (tabId, frameId, message, documentUrl, documentId) => {
  await load();
  const key = documentKey(tabId, frameId);
  if (documentId !== undefined && documentId === staleDocuments[key]) return;
  if (documentId !== undefined) tabDocuments = { ...tabDocuments, [key]: documentId };

  const previous = tabStates[tabId] ?? createTabState(hostFromUrl(documentUrl));
  const updated = recordEvent(previous, { signal: message.signal, count: message.count });
  if (updated === previous) return;

  // A signal from a frame can arrive before the top document is known; fill
  // the host in later so the site still lands in history.
  const host = previous.host || hostFromUrl(documentUrl);
  const state = { ...updated, host, lastSeen: Date.now() };
  tabStates = { ...tabStates, [tabId]: state };
  await saveTabStates();

  const summary = summarize(state);
  await setBadge(tabId, summary);
  if (summary.alert) await recordSite(state.host, summary);
};

const removeTab = async (tabId, { clearBadge, markStale }) => {
  await load();
  const [documents, remainingDocuments] = takeTabDocuments(tabDocuments, tabId);
  tabDocuments = remainingDocuments;
  if (markStale && Object.keys(documents).length > 0) {
    staleDocuments = { ...staleDocuments, ...documents };
  }
  if (!(tabId in tabStates)) return;
  const { [tabId]: _removed, ...rest } = tabStates;
  tabStates = rest;
  await saveTabStates();
  if (clearBadge) await api.action.setBadgeText({ tabId, text: '' });
};

const clearAllTabs = async () => {
  await load();
  tabStates = {};
  tabDocuments = {};
  staleDocuments = {};
  await saveTabStates();
  const tabs = await api.tabs.query({});
  await Promise.all(tabs.map((tab) => api.action.setBadgeText({ tabId: tab.id, text: '' })));
};

api.runtime.onMessage.addListener((message, sender) => {
  if (message === null || typeof message !== 'object') return;
  const tabId = sender.tab?.id;
  if (!Number.isInteger(tabId)) return;
  // Only the top frame's document URL is meaningful for per-site attribution.
  const frameId = sender.frameId ?? 0;
  const documentUrl = frameId === 0 ? sender.url : sender.tab.url;
  if (message.type === 'signal') {
    enqueue(() => handleSignal(tabId, frameId, message, documentUrl, sender.documentId));
  }
});

api.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') enqueue(() => removeTab(tabId, { clearBadge: true, markStale: true }));
});

api.tabs.onRemoved.addListener((tabId) => {
  enqueue(async () => {
    const [, remainingStale] = takeTabDocuments(staleDocuments, tabId);
    staleDocuments = remainingStale;
    await removeTab(tabId, { clearBadge: false, markStale: false });
  });
});

// Chrome-only event (prerendered page swap); optional chaining keeps
// Firefox's event page from failing at startup.
api.tabs.onReplaced?.addListener((addedTabId, removedTabId) => {
  enqueue(() => removeTab(removedTabId, { clearBadge: false, markStale: false }));
  enqueue(() => removeTab(addedTabId, { clearBadge: true, markStale: false }));
});

api.runtime.onInstalled.addListener(() => {
  enqueue(clearAllTabs);
});

enqueue(async () => {
  // Promise.resolve accepts both Promise-returning (MV3) and callback-only APIs.
  await Promise.resolve(api.action.setBadgeBackgroundColor({ color: ALERT_COLOR })).catch(() => {});
  await load();
});
