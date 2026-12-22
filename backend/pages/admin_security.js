import { scriptJson } from './safe_json.js';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAdminSecurity({
  csrfToken,
  totpEnabled,
  qrDataUrl = '',
  otpauthUri = '',
  recovery = { exists: false, remaining: 0 },
  newCodes = null,
  message = '',
}) {
  const secretMasked = totpEnabled ? '••••••••••••••••' : 'not configured';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Livocal Admin Security</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #04070d; color: #e8eef8;
    font-family: Inter, system-ui, -apple-system, Segoe UI, sans-serif; }
  .wrap { max-width: 860px; margin: 0 auto; padding: 28px 18px 60px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px;
    margin-bottom: 22px; }
  h1 { font-size: 20px; margin: 0; }
  a, button { font: inherit; }
  .btn { display: inline-block; padding: 9px 13px; border-radius: 9px; border: 1px solid #2a4058;
    background: #0a1624; color: #dce8f7; text-decoration: none; cursor: pointer; font-size: 12.5px; }
  .btn.primary { background: #16c98b; border-color: #16c98b; color: #04130d; font-weight: 700; }
  .btn.danger { border-color: rgba(239,68,68,.45); color: #ffb4b4; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
  .card { border: 1px solid #1b2c3f; border-radius: 14px; background: #08111d; padding: 18px; }
  .card h2 { margin: 0 0 10px; font-size: 14px; }
  .muted { color: #8fa4bd; font-size: 12px; line-height: 1.55; }
  .qr { display: block; width: 200px; height: 200px; margin: 12px auto; border-radius: 8px;
    background: #fff; padding: 8px; }
  code, pre { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
  .secret { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
  .secret code { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    background: #040c15; border: 1px solid #1b2c3f; border-radius: 8px; padding: 9px; font-size: 11px; }
  pre.codes { background: #040c15; border: 1px solid #2a4058; border-radius: 10px; padding: 14px;
    font-size: 14px; line-height: 1.8; letter-spacing: 1px; white-space: pre-wrap; }
  .warn { margin-top: 12px; padding: 10px 12px; border-radius: 9px; font-size: 12px;
    background: rgba(245, 158, 11, .12); border: 1px solid rgba(245, 158, 11, .4); color: #ffd58a; }
  .ok { margin-top: 12px; padding: 10px 12px; border-radius: 9px; font-size: 12px;
    background: rgba(22, 201, 139, .1); border: 1px solid rgba(22, 201, 139, .35); color: #9ff0cd; }
  form { margin: 0; }
</style>
</head>
<body>
  <main class="wrap">
    <header>
      <div>
        <h1>Admin Security</h1>
        <p class="muted" style="margin:4px 0 0">Two-factor authentication and recovery codes</p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap">
        <a class="btn" href="/admin">Back to dashboard</a>
        <form method="POST" action="/admin/logout">
          <input type="hidden" name="csrf" value="${esc(csrfToken)}">
          <button class="btn danger" type="submit">Log out</button>
        </form>
      </div>
    </header>

    ${message ? `<div class="ok">${esc(message)}</div>` : ''}

    <div class="grid">
      <section class="card">
        <h2>Authenticator app</h2>
        ${
          totpEnabled
            ? `<p class="muted">Scan this QR with Google Authenticator or Authy. The same
                 secret is stored in Render as <code>ADMIN_TOTP_SECRET</code>.</p>
               ${qrDataUrl ? `<img class="qr" src="${qrDataUrl}" alt="TOTP QR code">` : ''}
               <div class="secret">
                 <code id="secretText">${esc(secretMasked)}</code>
                 <button class="btn" type="button" onclick="toggleSecret()">Show</button>
               </div>
               <p class="muted" style="margin-top:10px">If you lose the phone, use a recovery code.
                 If both are lost, rotate <code>ADMIN_TOTP_SECRET</code> in Render (this logs out
                 every session and requires re-enrollment).</p>`
            : `<p class="muted">TOTP is not enabled. Add a base32 secret to Render as
                 <code>ADMIN_TOTP_SECRET</code> and redeploy. Until then, only the admin
                 password is required.</p>`
        }
      </section>

      <section class="card">
        <h2>Recovery codes</h2>
        ${
          newCodes
            ? `<div class="warn">Save these codes offline now. They will not be shown again.</div>
               <pre class="codes">${newCodes.map(esc).join('\n')}</pre>`
            : `<p class="muted">${
                recovery.exists
                  ? `${recovery.remaining} recovery code(s) remaining. Each code works once.`
                  : 'No recovery codes yet. Generate a set before you rely on 2FA.'
              }</p>
               <form method="POST" action="/admin/security/recovery" style="margin-top:12px">
                 <input type="hidden" name="csrf" value="${esc(csrfToken)}">
                 <button class="btn primary" type="submit">
                   ${recovery.exists ? 'Regenerate recovery codes' : 'Generate recovery codes'}
                 </button>
               </form>`
        }
        <p class="muted" style="margin-top:12px">Codes are stored only as hashes.
          A used code is removed immediately.</p>
      </section>
    </div>
  </main>
  <script>
    var secret = ${scriptJson(otpauthUri ? (otpauthUri.match(/secret=([^&]+)/) || [])[1] || '' : '')};
    function toggleSecret() {
      var el = document.getElementById('secretText');
      var btn = event.target;
      if (!el) return;
      if (el.dataset.shown === '1') {
        el.textContent = '••••••••••••••••';
        el.dataset.shown = '0';
        btn.textContent = 'Show';
      } else {
        el.textContent = secret || 'unavailable';
        el.dataset.shown = '1';
        btn.textContent = 'Hide';
      }
    }
  </script>
</body>
</html>`;
}
