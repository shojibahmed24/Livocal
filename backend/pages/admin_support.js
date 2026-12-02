function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmt(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('en-GB', { timeZone: 'UTC' }) + ' UTC'
    : esc(value);
}

function statusLabel(value) {
  return (
    {
      waiting_admin: 'Waiting for support',
      waiting_buyer: 'Waiting for buyer',
      resolved: 'Resolved',
      open: 'Open',
    }[String(value || '').toLowerCase()] || String(value || 'open')
  );
}

export function renderAdminSupport({
  threads = [],
  selected = null,
  messages = [],
  feedback = [],
  csrf = '',
  message = '',
}) {
  const list = threads.length
    ? threads
        .map(
          (t) => `<a class="thread${selected?.id === t.id ? ' active' : ''}"
            href="/admin/support?thread=${encodeURIComponent(t.id)}">
            <strong>${esc(t.subject || 'Support')}</strong>
            <span>${esc(t.buyerName || t.buyerUid || '')} · ${esc(statusLabel(t.status))}</span>
            <span>${fmt(t.lastMessageAt || t.createdAt)}</span>
          </a>`
        )
        .join('')
    : '<p class="muted">No support threads yet.</p>';

  const detail = selected
    ? `<div class="thread-head">
         <div><h2>${esc(selected.subject)}</h2>
         <p class="muted">${esc(selected.buyerName || selected.buyerUid)} · ${esc(statusLabel(selected.status))}</p></div>
         <form method="POST" action="/admin/support/${encodeURIComponent(selected.id)}/resolve">
           <input type="hidden" name="csrf" value="${esc(csrf)}">
           <button class="btn" type="submit">Mark resolved</button>
         </form>
       </div>
       <div class="messages">
         ${messages
           .map(
             (m) => `<div class="msg ${m.senderRole === 'admin' ? 'admin' : ''}">
               <div class="meta">${esc(m.senderRole === 'admin' ? 'Admin' : 'Buyer')} · ${fmt(m.createdAt)}</div>
               <div class="body">${esc(m.body)}</div>
             </div>`
           )
           .join('') || '<p class="muted">No messages.</p>'}
       </div>
       ${
         selected.status !== 'resolved'
           ? `<form method="POST" action="/admin/support/${encodeURIComponent(selected.id)}/reply" class="reply">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <textarea name="message" rows="4" required maxlength="4000"
                  placeholder="Reply to the buyer…"></textarea>
                <button class="btn primary" type="submit">Send reply</button>
              </form>`
           : '<p class="muted">Resolved. Reopen from the buyer side if needed.</p>'
       }`
    : '<p class="muted">Select a thread.</p>';

  const feedbackBlock = `
    <section class="card" style="margin-top:16px">
      <h2>App feedback / support messages</h2>
      <p class="muted">Sent from the app's Settings → Help → Contact support.</p>
      ${
        feedback.length
          ? feedback
              .map((f) => {
                const status = String(f.status || 'open');
                return `<div class="msg" style="margin-top:10px">
                  <div class="meta">${esc(f.userId || '')} · ${esc(f.phoneMasked || 'no phone')} · ${esc(f.platform || '')} ${esc(f.appVersion || '')} · ${fmt(f.createdAt)} · ${esc(status)}</div>
                  <div class="body">${esc(f.message || '')}</div>
                  ${
                    status !== 'resolved'
                      ? `<form method="POST" action="/admin/feedback/${encodeURIComponent(f.id)}/resolve" style="margin-top:6px">
                           <input type="hidden" name="csrf" value="${esc(csrf)}">
                           <button class="btn" type="submit">Mark resolved</button>
                         </form>`
                      : ''
                  }
                </div>`;
              })
              .join('')
          : '<p class="muted">No app feedback yet.</p>'
      }
    </section>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Support · Livocal Admin</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin:0; background:#04070d; color:#e8eef8; font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif; }
  main { max-width:1000px; margin:0 auto; padding:24px 16px 60px; }
  header { display:flex; align-items:center; justify-content:space-between; margin-bottom:18px; }
  h1 { font-size:20px; margin:0; } h2 { font-size:15px; margin:0; }
  .muted { color:#8fa4bd; font-size:12px; }
  .layout { display:grid; grid-template-columns:300px 1fr; gap:16px; }
  .card { border:1px solid #1b2c3f; border-radius:14px; background:#08111d; padding:16px; }
  .thread { display:flex; flex-direction:column; gap:3px; padding:10px 11px; border-radius:9px; color:#dce8f7; text-decoration:none; border:1px solid transparent; }
  .thread:hover, .thread.active { background:#0c1a29; border-color:#1b2c3f; }
  .thread span { color:#8fa4bd; font-size:10.5px; }
  .thread-head { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; margin-bottom:14px; }
  .messages { display:flex; flex-direction:column; gap:8px; margin-bottom:14px; }
  .msg { border:1px solid #1b2c3f; border-radius:10px; padding:10px 12px; background:#0b1625; }
  .msg.admin { border-color:rgba(24,201,139,.3); background:rgba(24,201,139,.06); }
  .msg .meta { font-size:10.5px; color:#8fa4bd; margin-bottom:4px; }
  .msg .body { white-space:pre-wrap; font-size:13px; }
  .reply { display:flex; flex-direction:column; gap:8px; }
  textarea { width:100%; padding:10px; border-radius:9px; border:1px solid #1b2c3f; background:#040c15; color:#e8eef8; font:inherit; }
  .btn { padding:8px 12px; border-radius:8px; border:1px solid #2a4058; background:#0a1624; color:#dce8f7; font:inherit; font-size:12px; cursor:pointer; text-decoration:none; }
  .btn.primary { background:#16c98b; border-color:#16c98b; color:#04130d; font-weight:700; }
  a { color:#18c98b; }
  @media (max-width:720px) { .layout { grid-template-columns:1fr; } }
</style>
</head>
<body>
<main>
  <header>
    <div><h1>Buyer support</h1><p class="muted">Reply to buyer threads</p></div>
    <a class="btn" href="/admin">Back to dashboard</a>
  </header>
  ${message ? `<div class="card" style="border-color:rgba(24,201,139,.35);margin-bottom:14px">${esc(message)}</div>` : ''}
  <div class="layout">
    <section class="card">${list}</section>
    <section class="card">${detail}</section>
  </div>
  ${feedbackBlock}
</main>
</body>
</html>`;
}
