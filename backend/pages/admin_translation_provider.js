function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ERROR_TEXT = {
  invalid_provider:
    'Invalid provider selection. The requested provider is not recognised.',
  not_configured:
    'That provider is not configured on this server. Add its required environment variables first.',
  save_failed: 'Could not save the translation provider setting. Try again.',
};

function errorText(code) {
  return (
    ERROR_TEXT[String(code || '')] ||
    'The translation provider setting could not be saved.'
  );
}

const SOURCE_LABELS = {
  admin: 'Admin setting',
  env: 'Environment default',
  env_fallback: 'Environment fallback — saved choice unavailable',
  fallback: 'Automatic fallback (environment provider unavailable)',
  none: 'No provider configured',
};

function normaliseActive(active) {
  const provider =
    active && typeof active === 'object'
      ? active.provider && typeof active.provider === 'object'
        ? active.provider
        : active
      : null;
  return {
    id: String(provider?.id ?? '')
      .trim()
      .toLowerCase(),
    displayName: String(provider?.displayName ?? '').trim(),
    storedProvider:
      active && typeof active === 'object'
        ? String(active.storedProvider ?? '')
            .trim()
            .toLowerCase()
        : '',
  };
}

export function renderAdminTranslationProvider({
  providers = [],
  active = null,
  activeSource = 'none',
  csrf = '',
  saved = false,
  reset = false,
  error = '',
  probe = null,
}) {
  const list = Array.isArray(providers) ? providers : [];
  const activeInfo = normaliseActive(active);
  const activeId = activeInfo.id;
  const matched = list.find(
    (provider) =>
      String(provider?.id ?? '')
        .trim()
        .toLowerCase() === activeId
  );
  const activeName =
    matched?.displayName || activeInfo.displayName || activeId || 'None';
  const rawSource =
    String(activeSource || (active && active.source) || 'none').trim() ||
    'none';
  const source = rawSource.toLowerCase();
  const sourceLabel = Object.prototype.hasOwnProperty.call(
    SOURCE_LABELS,
    source
  )
    ? SOURCE_LABELS[source]
    : rawSource;
  const storedProvider = activeInfo.storedProvider;
  const probeState =
    probe && typeof probe === 'object'
      ? String(probe.state ?? '').trim()
      : '';
  const storedUnavailable =
    storedProvider && source !== 'admin' && storedProvider !== activeId
      ? storedProvider
      : '';
  const storedWarning = storedUnavailable
    ? `<div class="banner err" role="alert">Saved provider "${esc(
        storedUnavailable
      )}" is unavailable (its API key may be missing); ${
        activeId
          ? `using fallback provider "${esc(activeId)}"`
          : 'no fallback provider is configured'
      }.</div>`
    : '';

  const cards = list
    .map((provider) => {
      const id = String(provider?.id ?? '').trim();
      const configured = Boolean(provider?.configured);
      const displayName = String(provider?.displayName || id || 'Provider');
      const checked = id.toLowerCase() === activeId && configured;
      const disabled = !configured;
      const requiredEnv = Array.isArray(provider?.requiredEnv)
        ? provider.requiredEnv
        : [];
      const envNames = requiredEnv.length
        ? requiredEnv.map((name) => esc(name)).join(', ')
        : 'none';
      const notes = String(provider?.notes || '');
      const concurrent = provider?.limits?.concurrentStreams;
      const hasConcurrent =
        concurrent !== undefined && concurrent !== null && concurrent !== '';

      return `<article class="provider${configured ? '' : ' off'}">
        <div class="provider-head">
          <label class="pick">
            <input type="radio" name="provider" value="${esc(id)}"${
              checked ? ' checked' : ''
            }${disabled ? ' disabled' : ''}>
            <span>
              <strong>${esc(displayName)}</strong>
              <span class="muted mono">${esc(id)}</span>
            </span>
          </label>
          <span class="pill${configured ? ' ok' : ' off'}">${
            configured ? 'Configured' : 'Not configured'
          }</span>
        </div>
        <p class="meta"><span class="muted">Required env:</span> <span class="mono">${envNames}</span></p>
        <p class="meta">${esc(provider?.supportedCount)} / ${esc(
          provider?.totalCount
        )} app languages</p>
        ${
          hasConcurrent
            ? `<p class="meta">Limit: up to ${esc(concurrent)} concurrent ${
                Number(concurrent) === 1 ? 'stream' : 'streams'
              }</p>`
            : ''
        }
        ${notes ? `<p class="note">${esc(notes)}</p>` : ''}
      </article>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Translation Provider · Livocal Admin</title>
<style>
  :root { color-scheme: dark; --accent:#34d399; --accent-ink:#04130d; --line:#1b2c3f; }
  * { box-sizing: border-box; }
  body { margin:0; background:#04070d; color:#e8eef8; font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif; }
  main { max-width:900px; margin:0 auto; padding:24px 16px 60px; }
  header { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px; }
  h1 { font-size:20px; margin:0; }
  .muted { color:#8fa4bd; font-size:12px; }
  .mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:11px; }
  .card { border:1px solid var(--line); border-radius:14px; background:#08111d; padding:16px; margin-bottom:14px; }
  .banner { margin-bottom:14px; padding:10px 12px; border-radius:10px; font-size:12.5px; border:1px solid var(--line); background:#0a1624; }
  .banner.ok { border-color:rgba(52,211,153,.4); background:rgba(52,211,153,.08); color:#a7f3d0; }
  .banner.err { border-color:rgba(255,107,107,.4); background:rgba(255,107,107,.08); color:#fecaca; }
  .active-name { margin:4px 0; font-size:15px; }
  .provider { border:1px solid var(--line); border-radius:14px; background:#08111d; padding:16px; margin-bottom:12px; }
  .provider.off { opacity:.78; }
  .provider-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:10px; }
  .pick { display:flex; align-items:flex-start; gap:10px; cursor:pointer; }
  .pick input { margin-top:3px; accent-color:var(--accent); }
  .pick strong { display:block; font-size:14px; }
  .pick .mono { display:block; margin-top:2px; }
  .pill { padding:3px 10px; border-radius:999px; border:1px solid var(--line); font-size:11px; font-weight:700; }
  .pill.ok { border-color:rgba(52,211,153,.3); background:rgba(52,211,153,.1); color:var(--accent); }
  .pill.off { border-color:rgba(148,163,184,.3); background:rgba(148,163,184,.1); color:#cbd5e1; }
  .meta { margin:5px 0; font-size:12.5px; }
  .note { margin:8px 0 0; color:#8fa4bd; font-size:12px; line-height:1.6; }
  .actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-top:16px; }
  .btn { display:inline-flex; align-items:center; justify-content:center; padding:10px 14px; border-radius:9px; border:1px solid #2a4058; background:#0a1624; color:#dce8f7; font:inherit; font-size:12.5px; cursor:pointer; text-decoration:none; }
  .btn.primary { background:var(--accent); border-color:var(--accent); color:var(--accent-ink); font-weight:800; }
  .btn.danger { border-color:rgba(255,107,107,.35); color:#fca5a5; }
  :focus-visible { outline:2px solid var(--accent); outline-offset:3px; border-radius:6px; }
  .note-foot { margin-top:14px; color:#8fa4bd; font-size:12px; line-height:1.6; }
  @media (max-width:640px) {
    header { flex-direction:column; align-items:flex-start; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration:.001ms !important; transition-duration:.001ms !important; }
  }
</style>
</head>
<body>
<main>
  <header>
    <div>
      <h1>Translation Provider</h1>
      <p class="muted">Runtime source of truth for realtime call translation.</p>
    </div>
    <div class="actions">
      <a class="btn" href="/admin">Back to dashboard</a>
    </div>
  </header>
  ${
    saved
      ? '<div class="banner ok" role="status">Translation provider saved. New calls use this provider immediately.</div>'
      : ''
  }
  ${
    reset
      ? '<div class="banner ok" role="status">Translation provider reset. New calls use the environment default.</div>'
      : ''
  }
  ${error ? `<div class="banner err" role="alert">${esc(errorText(error))}</div>` : ''}
  <section class="card">
    <p class="muted">Active provider</p>
    <p class="active-name"><strong>${esc(activeName)}</strong> <span class="mono">${esc(activeId || 'none')}</span></p>
    <p class="muted">Source: <span class="source-label">${esc(sourceLabel)}</span></p>
    <p class="muted">Probe: ${esc(probeState || 'unknown')}</p>
    ${storedWarning}
  </section>
  <form method="POST" action="/admin/translation-provider">
    <input type="hidden" name="csrf" value="${esc(csrf)}">
    ${cards}
    <div class="actions">
      <button class="btn primary" type="submit">Save provider</button>
      <span class="muted">Changes apply to new calls immediately. Active calls keep their pinned provider.</span>
    </div>
  </form>
  <form method="POST" action="/admin/translation-provider" style="margin-top:8px">
    <input type="hidden" name="csrf" value="${esc(csrf)}">
    <input type="hidden" name="action" value="reset">
    <button class="btn danger" type="submit">Use environment default</button>
  </form>
  <p class="note-foot">
    Only provider names and required environment variable names are shown here;
    API keys and secrets are never displayed. Unconfigured providers cannot be selected.
  </p>
</main>
</body>
</html>`;
}
