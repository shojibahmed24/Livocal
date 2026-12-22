const WEBHOOK_URL = String(process.env.ERROR_WEBHOOK_URL || '').trim();
const ALERT_WINDOW_MS = 60 * 1000;
const ALERT_MAX_PER_WINDOW = 8;
const ALERT_DEDUPE_MS = 60 * 1000;
let alertWindowStart = 0;
let alertsInWindow = 0;
const recentAlerts = new Map();

function clip(value, max = 1800) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function shouldSendAlert(key, now) {
  if (now - alertWindowStart > ALERT_WINDOW_MS) {
    alertWindowStart = now;
    alertsInWindow = 0;
  }
  const last = recentAlerts.get(key) || 0;
  if (last && now - last < ALERT_DEDUPE_MS) return false;
  if (alertsInWindow >= ALERT_MAX_PER_WINDOW) return false;
  if (recentAlerts.size > 200) {
    for (const [entryKey, at] of recentAlerts) {
      if (now - at > ALERT_DEDUPE_MS) recentAlerts.delete(entryKey);
    }
  }
  recentAlerts.set(key, now);
  alertsInWindow += 1;
  return true;
}

/** Fire-and-forget alert to the owner's Slack/Discord-compatible webhook. */
export function reportError({ source = 'relay', error, request } = {}) {
  if (!WEBHOOK_URL) return;
  const detail =
    error && error.stack ? error.stack : String(error || 'unknown error');
  const meta = request
    ? `${request.method || ''} ${request.originalUrl || request.url || ''}`
    : '';
  const key = `${source}:${meta}:${String(error?.message || error || 'error').slice(0, 160)}`;
  const now = Date.now();
  if (!shouldSendAlert(key, now)) return;
  const payload = {
    text: [
      `[Livocal] ${source}`,
      meta,
      clip(detail),
    ]
      .filter(Boolean)
      .join('\n'),
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: controller.signal,
  })
    .catch(() => {})
    .finally(() => clearTimeout(timer));
}

export function errorReportingConfigured() {
  return Boolean(WEBHOOK_URL);
}
