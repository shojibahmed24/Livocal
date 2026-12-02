const WEBHOOK_URL = String(process.env.ERROR_WEBHOOK_URL || '').trim();

function clip(value, max = 1800) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Fire-and-forget alert to the owner's Slack/Discord-compatible webhook. */
export function reportError({ source = 'relay', error, request } = {}) {
  if (!WEBHOOK_URL) return;
  const detail =
    error && error.stack ? error.stack : String(error || 'unknown error');
  const meta = request
    ? `${request.method || ''} ${request.originalUrl || request.url || ''}`
    : '';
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
