function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Minimal branded error page shared by the 404 and 500 boundaries. */
export function renderErrorPage({
  status = 500,
  title = 'Something went wrong',
  message = 'Please try again in a moment.',
  homeUrl = 'https://livocal.app',
} = {}) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeHome = escapeHtml(homeUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${safeTitle} · Livocal</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    background: #f4f7f6; color: #0f172a; padding: 24px;
  }
  .card {
    width: min(520px, 100%); background: #fff; border-radius: 20px;
    padding: 40px 32px; text-align: center;
    box-shadow: 0 18px 60px rgba(15, 23, 42, .10);
  }
  .badge {
    display: inline-block; padding: 6px 14px; border-radius: 999px;
    background: #d1fae5; color: #065f46; font-size: 13px;
    font-weight: 700; letter-spacing: .04em;
  }
  h1 { margin: 18px 0 10px; font-size: 28px; line-height: 1.2; }
  p { margin: 0 0 24px; color: #52607a; font-size: 16px; line-height: 1.55; }
  a {
    display: inline-block; padding: 12px 24px; border-radius: 999px;
    background: #10b981; color: #fff; text-decoration: none;
    font-weight: 700;
  }
  a:hover { background: #059669; }
  @media (prefers-color-scheme: dark) {
    body { background: #0b1220; color: #e2e8f0; }
    .card { background: #16203a; box-shadow: none; }
    p { color: #94a3b8; }
    .badge { background: #064e3b; color: #a7f3d0; }
  }
</style>
</head>
<body>
  <main class="card">
    <span class="badge">${status}</span>
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    <a href="${safeHome}">Back to Livocal</a>
  </main>
</body>
</html>`;
}
