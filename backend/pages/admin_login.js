function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAdminLogin({ csrfToken, totpEnabled, error = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Livocal Admin Login</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: radial-gradient(circle at 20% 0%, #11304a 0, #04070d 45%, #02040a 100%);
    color: #e8eef8; font-family: Inter, system-ui, -apple-system, Segoe UI, sans-serif;
  }
  .card {
    width: min(420px, calc(100vw - 32px)); padding: 30px;
    border: 1px solid rgba(120, 200, 255, .18); border-radius: 18px;
    background: rgba(8, 16, 28, .88); box-shadow: 0 30px 80px rgba(0,0,0,.55);
  }
  .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 22px; }
  .mark { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center;
    background: linear-gradient(135deg, #17c98b, #0b7a63); color: #04110d; font-weight: 800; }
  h1 { font-size: 19px; margin: 0; letter-spacing: .2px; }
  p.sub { margin: 2px 0 0; font-size: 11.5px; color: #8fa4bd; }
  label { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .8px;
    color: #8fa4bd; margin: 16px 0 6px; }
  input {
    width: 100%; padding: 12px 13px; border-radius: 10px; border: 1px solid #23384f;
    background: #07111d; color: #eef6ff; font-size: 14px; outline: none;
  }
  input:focus { border-color: #18c98b; box-shadow: 0 0 0 3px rgba(24,201,139,.14); }
  button {
    width: 100%; margin-top: 20px; padding: 12px; border: 0; border-radius: 10px;
    background: linear-gradient(135deg, #18c98b, #0fa473); color: #03120d;
    font-weight: 700; font-size: 14px; cursor: pointer;
  }
  button:hover { filter: brightness(1.06); }
  .err { margin-top: 14px; padding: 10px 12px; border-radius: 9px; font-size: 12px;
    background: rgba(239, 68, 68, .12); border: 1px solid rgba(239, 68, 68, .35); color: #ffb4b4; }
  .note { margin-top: 16px; font-size: 11px; line-height: 1.5; color: #7f93ab; }
  .code { font-variant-numeric: tabular-nums; letter-spacing: 3px; }
</style>
</head>
<body>
  <main class="card">
    <div class="brand">
      <div class="mark">L</div>
      <div>
        <h1>Livocal Admin</h1>
        <p class="sub">Control room sign-in</p>
      </div>
    </div>
    <form method="POST" action="/admin/login" autocomplete="off">
      <input type="hidden" name="csrf" value="${esc(csrfToken)}">
      <label for="password">Admin password</label>
      <input id="password" name="password" type="password" required
        autocomplete="current-password" autofocus>
      ${
        totpEnabled
          ? `<label for="code">Authenticator code</label>
             <input id="code" name="code" type="text" inputmode="numeric"
               autocomplete="one-time-code" class="code" placeholder="123456"
               maxlength="14" required>
             <p class="note">Open Google Authenticator / Authy and enter the 6-digit code.
               A recovery code also works and is consumed once.</p>`
          : `<p class="note">Two-factor authentication is not enabled yet.
               Set <code>ADMIN_TOTP_SECRET</code> in Render to require an authenticator code.</p>`
      }
      ${error ? `<div class="err">${esc(error)}</div>` : ''}
      <button type="submit">Sign in</button>
    </form>
    <p class="note">Protected area. Failed attempts are rate-limited and audited.</p>
  </main>
</body>
</html>`;
}
