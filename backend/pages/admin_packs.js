function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function money(value) {
  return Number(value || 0).toLocaleString('en-US');
}

const ERROR_TEXT = {
  save_failed: 'Could not save the pack settings. Try again.',
  missing_input: 'No pack values were submitted.',
};

function errorText(code) {
  if (!code) return '';
  if (ERROR_TEXT[code]) return ERROR_TEXT[code];
  if (code.startsWith('invalid_')) {
    return `Invalid value for ${code.replace('invalid_', '').replace(/_/g, ' ')}.`;
  }
  if (code.startsWith('missing_')) {
    return `Missing values for ${code.replace('missing_', '')}.`;
  }
  return 'The pack settings could not be saved.';
}

export function renderAdminPacks({
  packs = {},
  csrf = '',
  saved = false,
  reset = false,
  error = '',
}) {
  const ids = Object.keys(packs);
  const starter = packs[ids[0]] || { baseMinutes: 1, priceBdt: 1 };
  const starterPerMinute = starter.priceBdt / Math.max(1, starter.baseMinutes);

  const cards = ids
    .map((id) => {
      const pack = packs[id];
      const perMinuteBdt = pack.priceBdt / Math.max(1, pack.baseMinutes);
      const perMinuteUsdt = pack.priceUsdt / Math.max(1, pack.baseMinutes);
      const saving =
        id === ids[0]
          ? ''
          : Math.max(
              0,
              Math.round((1 - perMinuteBdt / starterPerMinute) * 100)
            );
      return `<article class="pack">
        <div class="pack-head">
          <div>
            <h2>${esc(pack.name)}</h2>
            <p class="muted mono">${esc(id)}</p>
          </div>
          <span class="pill">৳${money(pack.priceBdt)} · $${money(pack.priceUsdt)}</span>
        </div>
        <div class="fields">
          <label>
            <span>Minutes</span>
            <input type="number" name="minutes_${esc(id)}" value="${esc(pack.baseMinutes)}"
              min="1" max="10000" step="1" required inputmode="numeric">
          </label>
          <label>
            <span>Price (BDT)</span>
            <input type="number" name="bdt_${esc(id)}" value="${esc(pack.priceBdt)}"
              min="1" max="10000000" step="1" required inputmode="numeric">
          </label>
          <label>
            <span>Price (USDT)</span>
            <input type="number" name="usdt_${esc(id)}" value="${esc(pack.priceUsdt)}"
              min="1" max="1000000" step="1" required inputmode="numeric">
          </label>
        </div>
        <p class="rate">≈ ৳${perMinuteBdt.toFixed(2)}/min · $${perMinuteUsdt.toFixed(3)}/min${
          saving === '' ? ' · base rate' : ` · saves ${saving}%`
        }</p>
      </article>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Minute packs · Livocal Admin</title>
<style>
  :root { color-scheme: dark; --accent:#34d399; --accent-ink:#04130d; --line:#1b2c3f; }
  * { box-sizing: border-box; }
  body { margin:0; background:#04070d; color:#e8eef8; font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif; }
  main { max-width:900px; margin:0 auto; padding:24px 16px 60px; }
  header { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px; }
  h1 { font-size:20px; margin:0; } h2 { font-size:15px; margin:0; }
  .muted { color:#8fa4bd; font-size:12px; }
  .mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:11px; }
  .card { border:1px solid var(--line); border-radius:14px; background:#08111d; padding:16px; }
  .banner { margin-bottom:14px; padding:10px 12px; border-radius:10px; font-size:12.5px; border:1px solid var(--line); background:#0a1624; }
  .banner.ok { border-color:rgba(52,211,153,.4); background:rgba(52,211,153,.08); color:#a7f3d0; }
  .banner.err { border-color:rgba(255,107,107,.4); background:rgba(255,107,107,.08); color:#fecaca; }
  .pack { border:1px solid var(--line); border-radius:14px; background:#08111d; padding:16px; margin-bottom:12px; }
  .pack-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:12px; }
  .pill { padding:3px 10px; border-radius:999px; border:1px solid rgba(52,211,153,.3); background:rgba(52,211,153,.1); color:var(--accent); font-size:11px; font-weight:700; }
  .fields { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
  .fields label { display:flex; flex-direction:column; gap:5px; }
  .fields span { font-size:10.5px; font-weight:700; letter-spacing:.07em; text-transform:uppercase; color:#8fa4bd; }
  .fields input { width:100%; padding:9px 10px; border-radius:9px; border:1px solid var(--line); background:#040c15; color:#e8eef8; font:inherit; font-size:13px; }
  .rate { margin:10px 0 0; color:#8fa4bd; font-size:11.5px; }
  .actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-top:16px; }
  .btn { display:inline-flex; align-items:center; justify-content:center; padding:10px 14px; border-radius:9px; border:1px solid #2a4058; background:#0a1624; color:#dce8f7; font:inherit; font-size:12.5px; cursor:pointer; text-decoration:none; }
  .btn.primary { background:var(--accent); border-color:var(--accent); color:var(--accent-ink); font-weight:800; }
  .btn.danger { border-color:rgba(255,107,107,.35); color:#fca5a5; }
  :focus-visible { outline:2px solid var(--accent); outline-offset:3px; border-radius:6px; }
  .note { margin-top:14px; color:#8fa4bd; font-size:12px; line-height:1.6; }
  @media (max-width:640px) {
    .fields { grid-template-columns:1fr; }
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
      <h1>Minute packs</h1>
      <p class="muted">Backend source of truth for the app, pricing page and payments.</p>
    </div>
    <div class="actions">
      <a class="btn" href="/pricing" target="_blank" rel="noopener">View pricing</a>
      <a class="btn" href="/admin">Back to dashboard</a>
    </div>
  </header>
  ${
    saved
      ? '<div class="banner ok" role="status">Pack settings saved. The app and pricing page use these values immediately.</div>'
      : ''
  }
  ${
    reset
      ? '<div class="banner ok" role="status">Reset to launch defaults.</div>'
      : ''
  }
  ${error ? `<div class="banner err" role="alert">${esc(errorText(error))}</div>` : ''}
  <form method="POST" action="/admin/minute-packs">
    <input type="hidden" name="csrf" value="${esc(csrf)}">
    ${cards}
    <div class="actions">
      <button class="btn primary" type="submit">Save packs</button>
      <span class="muted">Changes apply to new app sessions and the public pricing page.</span>
    </div>
  </form>
  <form method="POST" action="/admin/minute-packs" data-confirm="Reset all packs to the launch defaults?" style="margin-top:8px">
    <input type="hidden" name="csrf" value="${esc(csrf)}">
    <input type="hidden" name="action" value="reset">
    <button class="btn danger" type="submit">Reset to defaults</button>
  </form>
  <p class="note">
    Google Play prices are managed in Play Console; the minutes credited after a
    verified Play purchase follow the values above. Manual bKash/Nagad, Binance
    Pay and USDT payments use the BDT/USDT prices above, and the backend ignores
    any amount sent by the client.
  </p>
</main>
<script src="/admin/admin-pages.js" defer></script>
</body>
</html>`;
}
