function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return esc(value);
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }) + ' UTC';
}

function money(amount, currency) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return esc(amount || '');
  return `${esc(currency || '')} ${num.toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })}`.trim();
}

function badge(status) {
  const value = String(status || 'pending').toLowerCase();
  return `<span class="badge badge-${esc(value)}">${esc(value)}</span>`;
}

function avatar(profile) {
  const name = profile.displayName || profile.name || 'Freelancer';
  if (profile.avatarUrl) {
    return `<img class="avatar" src="${esc(profile.avatarUrl)}" alt="${esc(name)}">`;
  }
  return `<span class="avatar avatar-fallback">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

const NAV = [
  ['/buyer', 'Dashboard', 'dashboard'],
  ['/buyer/freelancers', 'Find freelancers', 'freelancers'],
  ['/buyer/saved', 'Saved', 'saved'],
  ['/buyer/bookings', 'Bookings', 'bookings'],
  ['/buyer/receipts', 'Receipts', 'receipts'],
  ['/buyer/support', 'Support', 'support'],
  ['/buyer/profile', 'Profile', 'profile'],
];

function layout({ title, buyer, csrf, active = '', body, message = '' }) {
  const nav = NAV.map(
    ([href, label, key]) =>
      `<a class="nav-link${active === key ? ' active' : ''}" href="${href}">${label}</a>`
  ).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · Livocal</title>
<link rel="stylesheet" href="/buyer-assets/buyer.css">
</head>
<body>
<header class="topbar">
  <a class="brand" href="/buyer"><span class="brand-mark">L</span><span>Livocal</span></a>
  <nav class="nav">${nav}</nav>
  <form method="POST" action="/buyer/logout" class="logout">
    <input type="hidden" name="csrf" value="${esc(csrf)}">
    <button class="btn btn-ghost" type="submit">Log out</button>
  </form>
</header>
<main class="page">
  <div class="page-head">
    <div>
      <h1>${esc(title)}</h1>
      <p class="muted">${esc(buyer?.displayName || buyer?.name || 'Buyer')} · ${esc(buyer?.phoneLast4 ? `•••• ${buyer.phoneLast4}` : '')}</p>
    </div>
  </div>
  ${message ? `<div class="flash">${esc(message)}</div>` : ''}
  ${body}
</main>
<footer class="footer">Livocal · private buyer dashboard · <a href="/">Home</a></footer>
</body>
</html>`;
}

export function renderBuyerLogin({
  csrf,
  step = 'phone',
  phone = '',
  next = '',
  error = '',
}) {
  const body =
    step === 'code'
      ? `<p class="muted">Enter the 6-digit code sent to <strong>${esc(phone)}</strong>.</p>
         <form method="POST" action="/buyer/login/verify" class="form">
           <input type="hidden" name="csrf" value="${esc(csrf)}">
           <input type="hidden" name="next" value="${esc(next)}">
           <input type="hidden" name="timezone" id="buyerTimezone" value="">
           <label>Verification code</label>
           <input name="code" inputmode="numeric" autocomplete="one-time-code"
             maxlength="6" placeholder="123456" required autofocus>
           <button class="btn btn-primary" type="submit">Verify & continue</button>
         </form>
         <form method="POST" action="/buyer/login/send" class="form inline-form">
           <input type="hidden" name="csrf" value="${esc(csrf)}">
           <input type="hidden" name="phone" value="${esc(phone)}">
           <input type="hidden" name="next" value="${esc(next)}">
           <button class="link-btn" type="submit">Resend code</button>
         </form>`
      : `<p class="muted">Sign in with your phone number. We will send a 6-digit code.</p>
         <form method="POST" action="/buyer/login/send" class="form">
           <input type="hidden" name="csrf" value="${esc(csrf)}">
           <input type="hidden" name="next" value="${esc(next)}">
           <label>Phone number</label>
           <input name="phone" type="tel" autocomplete="tel" placeholder="+8801712345678"
             value="${esc(phone)}" required autofocus>
           <p class="hint">Include the country code. Bangladesh numbers can start with 01.</p>
           <button class="btn btn-primary" type="submit">Send code</button>
         </form>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Buyer sign in · Livocal</title>
<link rel="stylesheet" href="/buyer-assets/buyer.css">
</head>
<body class="auth-body">
<main class="auth-card">
  <a class="brand" href="/"><span class="brand-mark">L</span><span>Livocal</span></a>
  <h1>Buyer sign in</h1>
  ${error ? `<div class="error">${esc(error)}</div>` : ''}
  ${body}
  <p class="hint">Phone verification only. No password to remember.</p>
</main>
<script>
  try {
    var tz = document.getElementById('buyerTimezone');
    if (tz) tz.value = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch (e) {}
</script>
</body>
</html>`;
}

export function renderDashboard({ buyer, csrf, bookings = [], saved = [], receipts = [] }) {
  const upcoming = bookings.filter(
    (b) => new Date(b.endAt || b.startAt).getTime() > Date.now() && b.status !== 'cancelled'
  );
  const bookingRows = upcoming.length
    ? `<div class="stack">${upcoming
        .slice(0, 5)
        .map(
          (b) => `<a class="list-row" href="/buyer/bookings/${esc(b.id)}">
            <div><strong>${esc(b.hostName || 'Freelancer')}</strong>
              <span class="muted">${fmtDate(b.startAt)}</span></div>
            ${badge(b.status)}
          </a>`
        )
        .join('')}</div>`
    : `<p class="empty">No upcoming bookings. <a href="/buyer/freelancers">Find a freelancer</a>.</p>`;

  const savedCards = saved.length
    ? `<div class="card-grid">${saved
        .slice(0, 3)
        .map(
          (s) => `<a class="mini-card" href="/u/${esc(s.slug)}">
            ${avatar(s)}<div><strong>${esc(s.displayName || s.name || 'Freelancer')}</strong>
            <span class="muted">${esc(s.headline || '')}</span></div>
          </a>`
        )
        .join('')}</div>`
    : `<p class="empty">Nothing saved yet.</p>`;

  const receiptRows = receipts.length
    ? `<div class="stack">${receipts
        .slice(0, 4)
        .map(
          (r) => `<div class="list-row"><div><strong>${esc(r.label)}</strong>
            <span class="muted">${fmtDate(r.createdAt)}</span></div>
            <span>${money(r.amount, r.currency)}</span></div>`
        )
        .join('')}</div>`
    : `<p class="empty">No receipts yet.</p>`;

  const body = `
    <div class="grid-2">
      <section class="card">
        <div class="card-head"><h2>Upcoming bookings</h2><a href="/buyer/bookings">All</a></div>
        ${bookingRows}
      </section>
      <section class="card">
        <div class="card-head"><h2>Saved freelancers</h2><a href="/buyer/saved">All</a></div>
        ${savedCards}
      </section>
    </div>
    <section class="card">
      <div class="card-head"><h2>Recent receipts</h2><a href="/buyer/receipts">All</a></div>
      ${receiptRows}
    </section>
    <section class="card">
      <div class="card-head"><h2>Need help?</h2><a href="/buyer/support">Support</a></div>
      <p class="muted">Questions about a booking, payment, or call? Open a support thread and we will reply here.</p>
    </section>`;

  return layout({ title: 'Dashboard', buyer, csrf, active: 'dashboard', body });
}

export function renderFreelancers({ buyer, csrf, profiles = [], q = '' }) {
  const cards = profiles.length
    ? profiles
        .map(
          (p) => `<article class="freelancer-card">
            <a class="freelancer-head" href="/u/${esc(p.slug)}">
              ${avatar(p)}<div><strong>${esc(p.displayName || 'Freelancer')}</strong>
              <span class="muted">${esc(p.headline || '')}</span></div>
            </a>
            <div class="chips">${(Array.isArray(p.skills) ? p.skills : [])
              .slice(0, 3)
              .map((s) => `<span class="chip">${esc(s)}</span>`)
              .join('')}</div>
            <div class="card-actions">
              <a class="btn btn-ghost" href="/u/${esc(p.slug)}">View profile</a>
              <form method="POST" action="/buyer/saved">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="hostUid" value="${esc(p.id || p.uid || '')}">
                <input type="hidden" name="slug" value="${esc(p.slug)}">
                <input type="hidden" name="action" value="save">
                <button class="btn btn-primary" type="submit">Save</button>
              </form>
            </div>
          </article>`
        )
        .join('')
    : `<p class="empty">No published freelancers found.</p>`;

  const body = `
    <form method="GET" action="/buyer/freelancers" class="search-row">
      <input name="q" value="${esc(q)}" placeholder="Search name, skill, headline…">
      <button class="btn btn-primary" type="submit">Search</button>
    </form>
    <div class="card-grid">${cards}</div>`;
  return layout({ title: 'Find freelancers', buyer, csrf, active: 'freelancers', body });
}

export function renderSaved({ buyer, csrf, saved = [] }) {
  const cards = saved.length
    ? saved
        .map(
          (s) => `<article class="freelancer-card">
            <a class="freelancer-head" href="/u/${esc(s.slug)}">
              ${avatar(s)}<div><strong>${esc(s.displayName || 'Freelancer')}</strong>
              <span class="muted">${esc(s.headline || '')}</span></div>
            </a>
            <div class="card-actions">
              <a class="btn btn-ghost" href="/u/${esc(s.slug)}">View profile</a>
              <form method="POST" action="/buyer/saved">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="hostUid" value="${esc(s.hostUid)}">
                <input type="hidden" name="slug" value="${esc(s.slug)}">
                <input type="hidden" name="action" value="remove">
                <button class="btn btn-danger" type="submit">Remove</button>
              </form>
            </div>
          </article>`
        )
        .join('')
    : `<p class="empty">No saved freelancers yet. <a href="/buyer/freelancers">Browse freelancers</a>.</p>`;
  return layout({
    title: 'Saved freelancers',
    buyer,
    csrf,
    active: 'saved',
    body: `<div class="card-grid">${cards}</div>`,
  });
}

export function renderBookings({ buyer, csrf, bookings = [], message = '' }) {
  const rows = bookings.length
    ? bookings
        .map(
          (b) => `<div class="list-row">
            <a href="/buyer/bookings/${esc(b.id)}"><strong>${esc(b.hostName || 'Freelancer')}</strong>
              <span class="muted">${fmtDate(b.startAt)} → ${fmtDate(b.endAt)}</span></a>
            <div class="row-actions">${badge(b.status)}
              ${
                b.status !== 'cancelled'
                  ? `<form method="POST" action="/buyer/bookings/${esc(b.id)}/cancel">
                       <input type="hidden" name="csrf" value="${esc(csrf)}">
                       <button class="link-btn danger" type="submit">Cancel</button>
                     </form>`
                  : ''
              }
            </div>
          </div>`
        )
        .join('')
    : `<p class="empty">No bookings yet. <a href="/buyer/freelancers">Find a freelancer</a>.</p>`;

  const body = `
    <div class="card-head">
      <h2>Your bookings</h2>
      <form method="POST" action="/buyer/bookings/claim">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <button class="btn btn-ghost" type="submit">Claim guest bookings</button>
      </form>
    </div>
    <section class="card">${rows}</section>`;
  return layout({ title: 'Bookings', buyer, csrf, active: 'bookings', body, message });
}

export function renderBookingDetail({ buyer, csrf, booking }) {
  const body = `<section class="card">
    <div class="card-head"><h2>${esc(booking.hostName || 'Booking')}</h2>${badge(booking.status)}</div>
    <dl class="details">
      <dt>Start</dt><dd>${fmtDate(booking.startAt)}</dd>
      <dt>End</dt><dd>${fmtDate(booking.endAt)}</dd>
      <dt>Your note</dt><dd>${esc(booking.note || '—')}</dd>
      <dt>Reference</dt><dd class="mono">${esc(booking.id)}</dd>
    </dl>
    <div class="card-actions">
      <a class="btn btn-ghost" href="/buyer/bookings">Back to bookings</a>
      ${
        booking.hostSlug
          ? `<a class="btn btn-ghost" href="/u/${esc(booking.hostSlug)}">View freelancer</a>`
          : ''
      }
      ${
        booking.status !== 'cancelled'
          ? `<form method="POST" action="/buyer/bookings/${esc(booking.id)}/cancel">
               <input type="hidden" name="csrf" value="${esc(csrf)}">
               <button class="btn btn-danger" type="submit">Cancel booking</button>
             </form>`
          : ''
      }
    </div>
  </section>`;
  return layout({ title: 'Booking details', buyer, csrf, active: 'bookings', body });
}

export function renderReceipts({ buyer, csrf, receipts = [] }) {
  const rows = receipts.length
    ? receipts
        .map(
          (r) => `<tr>
            <td>${fmtDate(r.createdAt)}</td>
            <td><strong>${esc(r.label)}</strong><br><span class="muted">${esc(r.reference || '')}</span></td>
            <td>${money(r.amount, r.currency)}</td>
            <td>${badge(r.status)}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="empty">No receipts yet.</td></tr>`;
  const body = `<section class="card">
    <table class="table">
      <thead><tr><th>Date</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
  return layout({ title: 'Receipts', buyer, csrf, active: 'receipts', body });
}

export function renderSupport({ buyer, csrf, threads = [], message = '' }) {
  const rows = threads.length
    ? threads
        .map(
          (t) => `<a class="list-row" href="/buyer/support/${esc(t.id)}">
            <div><strong>${esc(t.subject)}</strong>
              <span class="muted">${esc(t.category || 'other')} · ${fmtDate(t.lastMessageAt || t.createdAt)}</span></div>
            ${badge(t.status)}
          </a>`
        )
        .join('')
    : `<p class="empty">No support threads yet.</p>`;

  const body = `<div class="grid-2">
    <section class="card">
      <h2>Your threads</h2>
      <div class="stack">${rows}</div>
    </section>
    <section class="card">
      <h2>New support thread</h2>
      <form method="POST" action="/buyer/support" class="form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <label>Subject</label>
        <input name="subject" maxlength="120" required>
        <label>Category</label>
        <select name="category">
          <option value="booking">Booking</option>
          <option value="payment">Payment</option>
          <option value="call">Call</option>
          <option value="account">Account</option>
          <option value="other">Other</option>
        </select>
        <label>Message</label>
        <textarea name="message" rows="5" maxlength="4000" required></textarea>
        <button class="btn btn-primary" type="submit">Send to support</button>
      </form>
    </section>
  </div>`;
  return layout({ title: 'Support', buyer, csrf, active: 'support', body, message });
}

export function renderSupportThread({ buyer, csrf, thread, messages = [] }) {
  const items = messages
    .map(
      (m) => `<div class="message ${m.senderRole === 'admin' ? 'message-admin' : ''}">
        <div class="message-meta">${esc(m.senderRole === 'admin' ? 'Livocal support' : 'You')} · ${fmtDate(m.createdAt)}</div>
        <div class="message-body">${esc(m.body)}</div>
      </div>`
    )
    .join('');
  const body = `<section class="card">
    <div class="card-head"><h2>${esc(thread.subject)}</h2>${badge(thread.status)}</div>
    <div class="stack">${items || '<p class="empty">No messages.</p>'}</div>
    ${
      thread.status !== 'resolved'
        ? `<form method="POST" action="/buyer/support/${esc(thread.id)}/messages" class="form">
             <input type="hidden" name="csrf" value="${esc(csrf)}">
             <label>Reply</label>
             <textarea name="message" rows="4" maxlength="4000" required></textarea>
             <button class="btn btn-primary" type="submit">Send reply</button>
           </form>`
        : '<p class="muted">This thread is resolved. Create a new thread if you need more help.</p>'
    }
    <a class="btn btn-ghost" href="/buyer/support">Back to support</a>
  </section>`;
  return layout({ title: thread.subject, buyer, csrf, active: 'support', body });
}

export function renderBuyerProfile({ buyer, csrf, message = '', error = '' }) {
  const body = `<section class="card narrow">
    <h2>Your profile</h2>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <form method="POST" action="/buyer/profile" class="form">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <label>Display name</label>
      <input name="displayName" value="${esc(buyer.displayName || '')}" maxlength="80" required>
      <label>Language</label>
      <select name="language">
        ${['bn', 'en']
          .map(
            (code) =>
              `<option value="${code}"${buyer.language === code ? ' selected' : ''}>${code === 'bn' ? 'বাংলা' : 'English'}</option>`
          )
          .join('')}
      </select>
      <label>Timezone</label>
      <input name="timezone" value="${esc(buyer.timezone || 'Asia/Dhaka')}" maxlength="64">
      <button class="btn btn-primary" type="submit">Save profile</button>
    </form>
    <p class="hint">Phone ${buyer.phoneLast4 ? `ending ${esc(buyer.phoneLast4)}` : ''} is verified. It is never shown publicly.</p>
  </section>`;
  return layout({ title: 'Profile', buyer, csrf, active: 'profile', body, message });
}
