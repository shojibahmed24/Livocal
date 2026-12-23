/** Add-contact deep link page for /add/:contact. */

export function renderAddContactPage({ digits }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Open in Livocal</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#04070d;color:#f2f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif}
  .card{max-width:420px;margin:20px;padding:28px;border-radius:20px;background:#0b1422;border:1px solid rgba(255,255,255,.08);text-align:center}
  h1{font-size:22px;margin:0 0 8px}
  p{color:#8fa0b6;font-size:14px;line-height:1.5}
  a.btn{display:inline-block;margin-top:12px;padding:13px 20px;border-radius:12px;background:#34d399;color:#04120c;font-weight:800;text-decoration:none}
</style>
</head>
<body>
<div class="card">
  <h1>Connect on Livocal</h1>
  <p>Open the Livocal app to start a chat with this contact.</p>
  <a class="btn" href="livocal://chat?phone=${digits}">Open in Livocal</a>
</div>
</body>
</html>`;
}
