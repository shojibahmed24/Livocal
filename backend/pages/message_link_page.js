/** Deep-link message page for /m/:slug. */

export function renderMessageLinkPage({ name, slug, esc, nonce }) {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Message ${name} — Livocal</title>
<style>
  body{margin:0;background:#04070d;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
  .card{max-width:420px;width:100%;background:#0c1424;border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:24px;text-align:center}
  h1{font-size:20px;margin:0 0 8px} p{color:#8b98ad;font-size:13px;line-height:1.6}
  .btn{display:block;margin-top:14px;padding:13px;border-radius:12px;text-decoration:none;font-weight:800;font-size:13.5px}
  .primary{background:#34d399;color:#04120c} .ghost{border:1px solid rgba(255,255,255,.15);color:#f1f5f9}
</style></head><body>
<div class="card">
  <h1>Message ${name}</h1>
  <p>Opening Livocal… If nothing happens, install/open the Livocal app.</p>
  <a class="btn primary" href="livocal://chat/${slug}">Open in Livocal</a>
  <a class="btn ghost" href="/u/${slug}">View profile</a>
  <a class="btn ghost" href="/book/${slug}">Book a call instead</a>
</div>
<script nonce="${esc(nonce)}">
  setTimeout(function(){ location.href = 'livocal://chat/${slug}'; }, 150);
</script>
</body></html>`;
}
