export const MAX_HISTORY = 50;

export function hostFromUrl(url) {
  if (typeof url !== 'string') return '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.hostname : '';
  } catch {
    return '';
  }
}

function isHistoryEntry(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof value.host === 'string' &&
    value.host.length > 0 &&
    Number.isFinite(value.signalCount) &&
    Number.isFinite(value.score) &&
    Number.isFinite(value.lastSeen)
  );
}

export function sanitizeHistory(stored) {
  if (!Array.isArray(stored)) return [];
  return stored.filter(isHistoryEntry).map(({ host, signalCount, score, lastSeen }) => ({
    host,
    signalCount,
    score,
    lastSeen,
  }));
}

// One entry per site: the newest visit replaces the older one, newest first.
export function upsertHistory(history, entry, limit = MAX_HISTORY) {
  const others = history.filter((item) => item.host !== entry.host);
  return [entry, ...others].sort((a, b) => b.lastSeen - a.lastSeen).slice(0, limit);
}
