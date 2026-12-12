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
      pending_review: 'Pending review',
      reviewed: 'Reviewed',
      actioned: 'Actioned',
      dismissed: 'Dismissed',
    }[String(value || '').toLowerCase()] || String(value || 'open')
  );
}

function fmtTimestamp(value) {
  if (value && typeof value.toDate === 'function') {
    return fmt(value.toDate().toISOString());
  }
  return fmt(value);
}

export function renderAdminSupport({
  threads = [],
  selected = null,
  messages = [],
  feedback = [],
  reports = [],
  csrf = '',
  message = '',
  feedbackQuery = '',
  feedbackStatus = 'all',
  feedbackPage = 1,
  feedbackTotal = 0,
  feedbackPageSize = 20,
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

  // Feedback filter + pagination links (server-side filtering).
  const pageSize = Math.max(1, Number(feedbackPageSize) || 20);
  const total = Math.max(0, Number(feedbackTotal) || 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, Number(feedbackPage) || 1), pageCount);
  const firstRow = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastRow = Math.min(total, currentPage * pageSize);

  function pageHref(page) {
    const params = new URLSearchParams();
    if (selected) params.set('thread', selected.id);
    if (feedbackQuery) params.set('q', feedbackQuery);
    if (feedbackStatus && feedbackStatus !== 'all') params.set('status', feedbackStatus);
    params.set('page', String(page));
    return `/admin/support?${params.toString()}`;
  }

  const csvParams = new URLSearchParams();
  if (feedbackQuery) csvParams.set('q', feedbackQuery);
  if (feedbackStatus && feedbackStatus !== 'all') csvParams.set('status', feedbackStatus);
  const csvHref = `/admin/support/feedback.csv${csvParams.toString() ? `?${csvParams.toString()}` : ''}`;

  const resetHref = selected
    ? `/admin/support?thread=${encodeURIComponent(selected.id)}`
    : '/admin/support';

  const feedbackBlock = `
    <section class="card" style="margin-top:16px">
      <h2>App feedback / support messages</h2>
      <p class="muted">Sent from the app's Settings → Help → Contact support.</p>
      <form class="filters" method="GET" action="/admin/support" role="search">
        ${selected ? `<input type="hidden" name="thread" value="${esc(selected.id)}">` : ''}
        <label class="sr-only" for="fbq">Search feedback</label>
        <input id="fbq" type="search" name="q" value="${esc(feedbackQuery)}"
          placeholder="Message, user id or phone…" autocomplete="off">
        <label class="sr-only" for="fb-status">Status</label>
        <select id="fb-status" name="status">
          <option value="all"${feedbackStatus === 'all' ? ' selected' : ''}>All statuses</option>
          <option value="open"${feedbackStatus === 'open' ? ' selected' : ''}>Open</option>
          <option value="resolved"${feedbackStatus === 'resolved' ? ' selected' : ''}>Resolved</option>
        </select>
        <button class="btn primary" type="submit">Filter</button>
        <a class="btn" href="${resetHref}">Reset</a>
        <a class="btn" href="${csvHref}">Export CSV</a>
      </form>
      <p class="muted" role="status">
        ${total === 0 ? 'No feedback matches.' : `Showing ${firstRow}–${lastRow} of ${total}.`}
      </p>
      <div class="feedback-list">
        ${
          feedback.length
            ? feedback
                .map((f) => {
                  const status = String(f.status || 'open');
                  return `<div class="msg fb-item">
                    <div class="meta">
                      <span class="status-pill ${esc(status.toLowerCase())}">${esc(statusLabel(status))}</span>
                      ${esc(f.userId || '')} · ${esc(f.phoneMasked || 'no phone')}
                      · ${esc(f.platform || '')} ${esc(f.appVersion || '')} · ${fmt(f.createdAt)}
                    </div>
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
      </div>
      ${
        pageCount > 1
          ? `<nav class="pager" aria-label="Feedback pages">
               <span>Page ${currentPage} of ${pageCount}</span>
               <span class="pager__links">
                 ${
                   currentPage > 1
                     ? `<a class="btn" href="${pageHref(currentPage - 1)}">Previous</a>`
                     : '<span class="btn" aria-disabled="true">Previous</span>'
                 }
                 ${
                   currentPage < pageCount
                     ? `<a class="btn" href="${pageHref(currentPage + 1)}">Next</a>`
                     : '<span class="btn" aria-disabled="true">Next</span>'
                 }
               </span>
             </nav>`
          : ''
      }
    </section>`;

  const reportsBlock = `
    <section class="card" id="reports" style="margin-top:16px">
      <h2>Safety reports</h2>
      <p class="muted">Reports filed from chat or calls. Review the evidence, then mark reviewed, actioned or dismissed.</p>
      <div class="feedback-list">
        ${
          reports.length
            ? reports
                .map((r) => {
                  const status = String(r.status || 'pending_review');
                  const id = encodeURIComponent(r.id);
                  return `<div class="msg fb-item">
                    <div class="meta">
                      <span class="status-pill ${esc(status.toLowerCase())}">${esc(statusLabel(status))}</span>
                      ${esc(r.reason || 'Report')} ·
                      reporter ${esc(r.reporterId || 'unknown')} →
                      ${esc(r.reportedUserName || r.reportedUserId || 'unknown')} ·
                      ${fmtTimestamp(r.timestamp || r.createdAt)}
                    </div>
                    <div class="body">
                      ${r.recentMessages && r.recentMessages.length
                        ? `${Number(r.recentMessages.length)} recent message(s) attached`
                        : 'No message sample attached'}
                    </div>
                    <form method="POST" action="/admin/reports/${id}/action" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
                      <input type="hidden" name="csrf" value="${esc(csrf)}">
                      ${
                        status === 'pending_review'
                          ? `<button class="btn" name="action" value="reviewed" type="submit">Mark reviewed</button>
                             <button class="btn primary" name="action" value="actioned" type="submit">Action taken</button>
                             <button class="btn" name="action" value="dismissed" type="submit">Dismiss</button>`
                          : status === 'reviewed'
                            ? `<button class="btn primary" name="action" value="actioned" type="submit">Action taken</button>
                               <button class="btn" name="action" value="dismissed" type="submit">Dismiss</button>`
                            : `<button class="btn" name="action" value="reviewed" type="submit">Reopen review</button>`
                      }
                    </form>
                  </div>`;
                })
                .join('')
            : '<p class="muted">No safety reports yet.</p>'
        }
      </div>
    </section>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Support · Livocal Admin</title>
<style>
  :root { color-scheme: dark; --accent:#34d399; --accent-ink:#04130d; }
  * { box-sizing: border-box; }
  body { margin:0; background:#04070d; color:#e8eef8; font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif; }
  main { max-width:1000px; margin:0 auto; padding:24px 16px 60px; }
  header { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px; }
  h1 { font-size:20px; margin:0; } h2 { font-size:15px; margin:0; }
  .muted { color:#8fa4bd; font-size:12px; }
  .sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; border:0; }
  .layout { display:grid; grid-template-columns:300px minmax(0,1fr); gap:16px; }
  .card { border:1px solid #1b2c3f; border-radius:14px; background:#08111d; padding:16px; }
  .thread { display:flex; flex-direction:column; gap:3px; padding:10px 11px; border-radius:9px; color:#dce8f7; text-decoration:none; border:1px solid transparent; }
  .thread:hover, .thread.active { background:#0c1a29; border-color:#1b2c3f; }
  .thread span { color:#8fa4bd; font-size:10.5px; }
  .thread-head { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; margin-bottom:14px; }
  .messages { display:flex; flex-direction:column; gap:8px; margin-bottom:14px; }
  .msg { border:1px solid #1b2c3f; border-radius:10px; padding:10px 12px; background:#0b1625; }
  .msg.admin { border-color:rgba(52,211,153,.3); background:rgba(52,211,153,.06); }
  .msg .meta { font-size:10.5px; color:#8fa4bd; margin-bottom:4px; overflow-wrap:anywhere; }
  .msg .body { white-space:pre-wrap; font-size:13px; overflow-wrap:anywhere; }
  .reply { display:flex; flex-direction:column; gap:8px; }
  textarea { width:100%; padding:10px; border-radius:9px; border:1px solid #1b2c3f; background:#040c15; color:#e8eef8; font:inherit; }
  .btn { display:inline-flex; align-items:center; justify-content:center; padding:8px 12px; border-radius:8px; border:1px solid #2a4058; background:#0a1624; color:#dce8f7; font:inherit; font-size:12px; cursor:pointer; text-decoration:none; }
  .btn:hover { border-color:#3b5674; }
  .btn.primary { background:var(--accent); border-color:var(--accent); color:var(--accent-ink); font-weight:700; }
  .btn[aria-disabled="true"] { opacity:.45; cursor:default; }
  a { color:var(--accent); }
  :focus-visible { outline:2px solid var(--accent); outline-offset:3px; border-radius:6px; }
  .filters { display:grid; grid-template-columns:minmax(0,1fr) 160px auto auto auto; gap:8px; align-items:center; margin:12px 0 10px; }
  .filters input, .filters select { width:100%; padding:9px 10px; border-radius:9px; border:1px solid #1b2c3f; background:#040c15; color:#e8eef8; font:inherit; font-size:12px; }
  .filters .btn { white-space:nowrap; }
  .fb-item { margin-top:10px; }
  .status-pill { display:inline-block; margin-right:6px; padding:1px 7px; border-radius:999px; border:1px solid #2a4058; background:#0a1624; color:#8fa4bd; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; }
  .status-pill.open { border-color:rgba(52,211,153,.35); background:rgba(52,211,153,.1); color:var(--accent); }
  .status-pill.resolved { border-color:rgba(139,152,173,.3); color:#8fa4bd; }
  .pager { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-top:12px; font-size:11.5px; color:#8fa4bd; }
  .pager__links { display:flex; gap:8px; }
  @media (max-width:720px) {
    .layout { grid-template-columns:1fr; }
    .filters { grid-template-columns:1fr 1fr; }
    .filters input[type="search"] { grid-column:1 / -1; }
    .thread-head { flex-direction:column; }
    .pager { flex-direction:column; align-items:flex-start; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration:.001ms !important; transition-duration:.001ms !important; }
  }
</style>
</head>
<body>
<main>
  <header>
    <div><h1>Buyer support</h1><p class="muted">Reply to buyer threads and triage app feedback</p></div>
    <a class="btn" href="/admin">Back to dashboard</a>
  </header>
  ${message ? `<div class="card" style="border-color:rgba(52,211,153,.35);margin-bottom:14px">${esc(message)}</div>` : ''}
  <div class="layout">
    <section class="card">${list}</section>
    <section class="card">${detail}</section>
  </div>
  ${feedbackBlock}
  ${reportsBlock}
</main>
</body>
</html>`;
}
