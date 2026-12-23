/** Admin waitlist inbox shell; data loads from /admin/waitlist.js. */

export function renderAdminWaitlistPage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Waitlist · Livocal admin</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#04070d;color:#e7eef7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px}
  h1{font-size:20px;margin:0 0 4px}
  .sub{color:#8fa0b6;font-size:12.5px;margin-bottom:18px}
  .bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
  button{padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#e7eef7;font-size:12.5px;font-weight:700;cursor:pointer}
  button:hover{background:rgba(255,255,255,.09)}
  .count{color:#34d399;font-weight:800;font-size:12.5px}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  th,td{text-align:left;padding:9px 10px;border-bottom:1px solid rgba(255,255,255,.07)}
  th{color:#8fa0b6;font-size:10.5px;text-transform:uppercase;letter-spacing:.08em}
  td.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px}
  .empty{padding:30px;color:#8fa0b6;text-align:center}
  a{color:#34d399}
</style>
</head>
<body>
  <h1>Waitlist</h1>
  <p class="sub">Everyone who asked for early access on <a href="/">livocal.app</a>. Newest first.</p>
  <div class="bar">
    <span class="count" id="count">loading…</span>
    <button id="reload" type="button">Reload</button>
    <button id="csv" type="button">Download CSV</button>
    <button id="copy" type="button">Copy emails</button>
  </div>
  <div id="table"></div>
<script src="/admin/waitlist.js" defer></script>
</body>
</html>`;
}
