import {
  buyerDir,
  buyerLang,
  buyerLangOptions,
  buyerT,
} from '../services/buyer/i18n.js';
import { safeTimeZone } from '../services/buyer/timezone.js';

// Cache-buster for /buyer-assets static files.
const ASSET_VERSION = (
  process.env.RENDER_GIT_COMMIT ||
  process.env.GIT_COMMIT ||
  'dev'
).slice(0, 8);

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function t(lang, key, params = {}) {
  return buyerT(lang, key, params);
}

function localeFor(lang) {
  return {
    en: 'en-GB',
    bn: 'bn-BD',
    hi: 'hi-IN',
    ar: 'ar-AE',
    es: 'es-ES',
    fr: 'fr-FR',
    de: 'de-DE',
  }[buyerLang(lang)] || 'en-GB';
}

function fmtDate(value, lang = 'en', tz = 'Asia/Dhaka') {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return esc(value);
  return date.toLocaleString(localeFor(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: safeTimeZone(tz),
    timeZoneName: 'short',
  });
}

function money(amount, currency) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return esc(amount || '');
  return `${esc(currency || '')} ${num.toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })}`.trim();
}

function duration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

const STATUS_LABELS = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  open: 'Open',
  resolved: 'Resolved',
  waiting_admin: 'Waiting for support',
  waiting_buyer: 'Waiting for you',
  verified: 'Verified',
  flagged: 'Flagged',
  completed: 'Completed',
  refunded: 'Refunded',
  approved: 'Approved',
  rejected: 'Rejected',
};

function badge(status) {
  const value = String(status || 'pending').toLowerCase();
  const label = STATUS_LABELS[value] || value.replace(/_/g, ' ');
  return `<span class="badge badge-${esc(value)}">${esc(label)}</span>`;
}

function avatar(profile) {
  const name = profile.displayName || profile.name || 'Freelancer';
  if (profile.avatarUrl) {
    return `<img class="avatar" src="${esc(profile.avatarUrl)}" alt="${esc(name)}">`;
  }
  return `<span class="avatar avatar-fallback">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

function langSelect(lang) {
  return `<select class="lang-select" aria-label="Language"
    onchange="location.href=this.value">${buyerLangOptions(lang).replace(
      /<option value="([a-z]{2})"/g,
      '<option value="?lang=$1"'
    )}</select>`;
}

function layout({ title, buyer, csrf, active = '', body, message = '', lang = 'en' }) {
  const nav = [
    ['/buyer', 'dashboard', 'dashboard'],
    ['/buyer/notifications', 'notifications', 'notifications'],
    ['/buyer/freelancers', 'freelancers', 'freelancers'],
    ['/buyer/saved', 'saved', 'saved'],
    ['/buyer/bookings', 'bookings', 'bookings'],
    ['/buyer/calls', 'callsHistory', 'calls'],
    ['/buyer/receipts', 'receipts', 'receipts'],
    ['/buyer/support', 'support', 'support'],
    ['/buyer/profile', 'profile', 'profile'],
  ]
    .map(
      ([href, label, key]) =>
        `<a class="nav-link${active === key ? ' active' : ''}" href="${href}">${esc(t(lang, label))}${
          key === 'notifications' && Number(buyer?.unreadNotifications || 0) > 0
            ? `<span class="nav-badge">${Number(buyer.unreadNotifications)}</span>`
            : ''
        }</a>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="${esc(buyerLang(lang))}" dir="${buyerDir(lang)}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · Livocal</title>
<link rel="stylesheet" href="/buyer-assets/buyer.css?v=${ASSET_VERSION}">
</head>
<body>
<header class="topbar">
  <a class="brand" href="/buyer"><span class="brand-mark">L</span><span>Livocal</span></a>
  <nav class="nav">${nav}</nav>
  <div class="top-actions">
    ${langSelect(lang)}
    <form method="POST" action="/buyer/logout" class="logout">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <button class="btn btn-ghost" type="submit">${esc(t(lang, 'logout'))}</button>
    </form>
  </div>
</header>
<main class="page">
  <div class="page-head">
    <div>
      <h1>${esc(title)}</h1>
      <p class="muted">${esc(buyer?.displayName || buyer?.name || t(lang, 'profile'))} · ${esc(buyer?.phoneLast4 ? `•••• ${buyer.phoneLast4}` : '')}</p>
    </div>
  </div>
  ${message ? `<div class="flash">${esc(message)}</div>` : ''}
  ${body}
</main>
<footer class="footer">Livocal · ${esc(t(lang, 'profile'))} · <a href="/">Home</a></footer>
</body>
</html>`;
}

export function renderBuyerLogin({
  csrf,
  step = 'phone',
  phone = '',
  next = '',
  error = '',
  lang = 'en',
}) {
  const body =
    step === 'code'
      ? `<p class="muted">${esc(t(lang, 'codeSubtitle'))}</p>
         <form method="POST" action="/buyer/login/verify" class="form">
           <input type="hidden" name="csrf" value="${esc(csrf)}">
           <input type="hidden" name="next" value="${esc(next)}">
           <input type="hidden" name="timezone" id="buyerTimezone" value="">
           <input type="hidden" name="language" value="${esc(buyerLang(lang))}">
           <label>${esc(t(lang, 'codeLabel'))}</label>
           <input name="code" inputmode="numeric" autocomplete="one-time-code"
             maxlength="6" placeholder="123456" required autofocus>
           <button class="btn btn-primary" type="submit">${esc(t(lang, 'verify'))}</button>
         </form>
         <form method="POST" action="/buyer/login/send" class="form inline-form">
           <input type="hidden" name="csrf" value="${esc(csrf)}">
           <input type="hidden" name="phone" value="${esc(phone)}">
           <input type="hidden" name="next" value="${esc(next)}">
           <button class="link-btn" type="submit">${esc(t(lang, 'resend'))}</button>
         </form>`
      : `<p class="muted">${esc(t(lang, 'loginSubtitle'))}</p>
         <form method="POST" action="/buyer/login/send" class="form">
           <input type="hidden" name="csrf" value="${esc(csrf)}">
           <input type="hidden" name="next" value="${esc(next)}">
           <label>${esc(t(lang, 'phoneLabel'))}</label>
           <input name="phone" type="tel" autocomplete="tel" placeholder="+8801712345678"
             value="${esc(phone)}" required autofocus>
           <button class="btn btn-primary" type="submit">${esc(t(lang, 'sendCode'))}</button>
         </form>`;

  return `<!DOCTYPE html>
<html lang="${esc(buyerLang(lang))}" dir="${buyerDir(lang)}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>${esc(t(lang, 'loginTitle'))} · Livocal</title>
<link rel="stylesheet" href="/buyer-assets/buyer.css?v=${ASSET_VERSION}">
</head>
<body class="auth-body">
<main class="auth-card">
  <div class="auth-head">
    <a class="brand" href="/"><span class="brand-mark">L</span><span>Livocal</span></a>
    ${langSelect(lang)}
  </div>
  <h1>${esc(t(lang, step === 'code' ? 'codeTitle' : 'loginTitle'))}</h1>
  ${error ? `<div class="error">${esc(error)}</div>` : ''}
  ${body}
  <p class="hint">${esc(t(lang, 'loginHint'))}</p>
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

export function renderDashboard({ buyer, csrf, bookings = [], saved = [], receipts = [], lang = 'en' }) {
  const upcoming = bookings.filter(
    (b) => new Date(b.endAt || b.startAt).getTime() > Date.now() && b.status !== 'cancelled'
  );
  const bookingRows = upcoming.length
    ? `<div class="stack">${upcoming
        .slice(0, 5)
        .map(
          (b) => `<a class="list-row" href="/buyer/bookings/${esc(b.id)}">
            <div><strong>${esc(b.hostName || t(lang, 'freelancers'))}</strong>
              <span class="muted">${fmtDate(b.startAt, lang, buyer?.timezone)}</span></div>
            ${badge(b.status)}
          </a>`
        )
        .join('')}</div>`
    : `<p class="empty">${esc(t(lang, 'noUpcoming'))} <a href="/buyer/freelancers">${esc(t(lang, 'findFreelancer'))}</a>.</p>`;

  const savedCards = saved.length
    ? `<div class="card-grid">${saved
        .slice(0, 3)
        .map(
          (s) => `<a class="mini-card" href="/u/${esc(s.slug)}">
            ${avatar(s)}<div><strong>${esc(s.displayName || t(lang, 'freelancers'))}</strong>
            <span class="muted">${esc(s.headline || '')}</span></div>
          </a>`
        )
        .join('')}</div>`
    : `<p class="empty">${esc(t(lang, 'noSaved'))}</p>`;

  const receiptRows = receipts.length
    ? `<div class="stack">${receipts
        .slice(0, 4)
        .map(
          (r) => `<div class="list-row"><div><strong>${esc(r.label)}</strong>
            <span class="muted">${fmtDate(r.createdAt, lang, buyer?.timezone)}</span></div>
            <span>${money(r.amount, r.currency)}</span></div>`
        )
        .join('')}</div>`
    : `<p class="empty">${esc(t(lang, 'noReceipts'))}</p>`;

  const body = `
    <div class="grid-2">
      <section class="card">
        <div class="card-head"><h2>${esc(t(lang, 'upcoming'))}</h2><a href="/buyer/bookings">${esc(t(lang, 'all'))}</a></div>
        ${bookingRows}
      </section>
      <section class="card">
        <div class="card-head"><h2>${esc(t(lang, 'savedFreelancers'))}</h2><a href="/buyer/saved">${esc(t(lang, 'all'))}</a></div>
        ${savedCards}
      </section>
    </div>
    <section class="card">
      <div class="card-head"><h2>${esc(t(lang, 'recentReceipts'))}</h2><a href="/buyer/receipts">${esc(t(lang, 'all'))}</a></div>
      ${receiptRows}
    </section>
    <section class="card">
      <div class="card-head"><h2>${esc(t(lang, 'needHelp'))}</h2><a href="/buyer/support">${esc(t(lang, 'support'))}</a></div>
      <p class="muted">${esc(t(lang, 'supportText'))}</p>
    </section>`;

  return layout({ title: t(lang, 'dashboard'), buyer, csrf, active: 'dashboard', body, lang });
}

export function renderFreelancers({ buyer, csrf, profiles = [], q = '', lang = 'en' }) {
  const cards = profiles.length
    ? profiles
        .map(
          (p) => `<article class="freelancer-card">
            <a class="freelancer-head" href="/u/${esc(p.slug)}">
              ${avatar(p)}<div><strong>${esc(p.displayName || t(lang, 'freelancers'))}</strong>
              <span class="muted">${esc(p.headline || '')}</span></div>
            </a>
            <div class="chips">${(Array.isArray(p.skills) ? p.skills : [])
              .slice(0, 3)
              .map((s) => `<span class="chip">${esc(s)}</span>`)
              .join('')}</div>
            <div class="card-actions">
              <a class="btn btn-ghost" href="/u/${esc(p.slug)}">${esc(t(lang, 'viewProfile'))}</a>
              <form method="POST" action="/buyer/saved">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="hostUid" value="${esc(p.id || p.uid || '')}">
                <input type="hidden" name="slug" value="${esc(p.slug)}">
                <input type="hidden" name="action" value="save">
                <button class="btn btn-primary" type="submit">${esc(t(lang, 'save'))}</button>
              </form>
            </div>
          </article>`
        )
        .join('')
    : `<p class="empty">${esc(t(lang, 'noFreelancers'))}</p>`;

  const body = `
    <form method="GET" action="/buyer/freelancers" class="search-row">
      <input name="q" value="${esc(q)}" placeholder="${esc(t(lang, 'searchPlaceholder'))}">
      <button class="btn btn-primary" type="submit">${esc(t(lang, 'search'))}</button>
    </form>
    <div class="card-grid">${cards}</div>`;
  return layout({ title: t(lang, 'freelancers'), buyer, csrf, active: 'freelancers', body, lang });
}

export function renderSaved({ buyer, csrf, saved = [], lang = 'en' }) {
  const cards = saved.length
    ? saved
        .map(
          (s) => `<article class="freelancer-card">
            <a class="freelancer-head" href="/u/${esc(s.slug)}">
              ${avatar(s)}<div><strong>${esc(s.displayName || t(lang, 'freelancers'))}</strong>
              <span class="muted">${esc(s.headline || '')}</span></div>
            </a>
            <div class="card-actions">
              <a class="btn btn-ghost" href="/u/${esc(s.slug)}">${esc(t(lang, 'viewProfile'))}</a>
              <form method="POST" action="/buyer/saved">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="hostUid" value="${esc(s.hostUid)}">
                <input type="hidden" name="slug" value="${esc(s.slug)}">
                <input type="hidden" name="action" value="remove">
                <button class="btn btn-danger" type="submit">${esc(t(lang, 'remove'))}</button>
              </form>
            </div>
          </article>`
        )
        .join('')
    : `<p class="empty">${esc(t(lang, 'noSavedLong'))} <a href="/buyer/freelancers">${esc(t(lang, 'browseFreelancers'))}</a>.</p>`;
  return layout({
    title: t(lang, 'saved'),
    buyer,
    csrf,
    active: 'saved',
    body: `<div class="card-grid">${cards}</div>`,
    lang,
  });
}

export function renderBookings({ buyer, csrf, bookings = [], message = '', lang = 'en' }) {
  const rows = bookings.length
    ? bookings
        .map(
          (b) => `<div class="list-row">
            <a href="/buyer/bookings/${esc(b.id)}"><strong>${esc(b.hostName || t(lang, 'freelancers'))}</strong>
              <span class="muted">${fmtDate(b.startAt, lang, buyer?.timezone)} → ${fmtDate(b.endAt, lang, buyer?.timezone)}</span>
              ${
                b.status !== 'cancelled' &&
                b.rescheduleStatus === 'pending' &&
                b.requestedStartAt
                  ? `<span class="muted">${esc(t(lang, 'reschedulePending'))}: ${fmtDate(b.requestedStartAt, lang, buyer?.timezone)}</span>`
                  : ''
              }</a>
            <div class="row-actions">${badge(b.status)}
              ${
                b.status !== 'cancelled'
                  ? `<form method="POST" action="/buyer/bookings/${esc(b.id)}/cancel">
                       <input type="hidden" name="csrf" value="${esc(csrf)}">
                       <button class="link-btn danger" type="submit">${esc(t(lang, 'cancel'))}</button>
                     </form>`
                  : ''
              }
            </div>
          </div>`
        )
        .join('')
    : `<p class="empty">${esc(t(lang, 'noBookings'))} <a href="/buyer/freelancers">${esc(t(lang, 'findFreelancer'))}</a>.</p>`;

  const body = `
    <div class="card-head">
      <h2>${esc(t(lang, 'bookings'))}</h2>
      <form method="POST" action="/buyer/bookings/claim">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <button class="btn btn-ghost" type="submit">${esc(t(lang, 'claimBookings'))}</button>
      </form>
    </div>
    <section class="card">${rows}</section>`;
  return layout({ title: t(lang, 'bookings'), buyer, csrf, active: 'bookings', body, message, lang });
}

export function renderBookingDetail({
  buyer,
  csrf,
  booking,
  message = '',
  lang = 'en',
}) {
  const timezone = safeTimeZone(buyer?.timezone);
  const endMs = new Date(booking.endAt || booking.startAt).getTime();
  const isPast = Number.isFinite(endMs) && endMs < Date.now();
  const pending =
    booking.rescheduleStatus === 'pending' && booking.requestedStartAt;
  const rescheduleBlock =
    booking.status === 'cancelled'
      ? ''
      : isPast
        ? `<div class="reschedule-box"><strong>${esc(t(lang, 'reschedulePast'))}</strong></div>`
        : pending
        ? `<div class="reschedule-box">
             <strong>${esc(t(lang, 'rescheduleRequested'))}</strong>
             <div class="muted">${fmtDate(booking.requestedStartAt, lang, timezone)} → ${fmtDate(booking.requestedEndAt, lang, timezone)}</div>
             ${booking.rescheduleNote ? `<div class="muted">${esc(booking.rescheduleNote)}</div>` : ''}
             <form method="POST" action="/buyer/bookings/${esc(booking.id)}/reschedule/cancel">
               <input type="hidden" name="csrf" value="${esc(csrf)}">
               <button class="btn btn-ghost" type="submit">${esc(t(lang, 'cancelRescheduleRequest'))}</button>
             </form>
           </div>`
        : `<div class="reschedule-box">
             <strong>${esc(t(lang, 'requestNewTime'))}</strong>
             <form method="POST" action="/buyer/bookings/${esc(booking.id)}/reschedule" class="reschedule-form">
               <input type="hidden" name="csrf" value="${esc(csrf)}">
               <label>${esc(t(lang, 'newDate'))}
                 <input type="date" name="newDate" required>
               </label>
               <label>${esc(t(lang, 'newTime'))}
                 <input type="time" name="newTime" required>
               </label>
               <label>${esc(t(lang, 'rescheduleNote'))}
                 <input name="note" maxlength="300">
               </label>
               <p class="hint">${esc(t(lang, 'timezoneHint', { timezone }))}</p>
               <button class="btn" type="submit">${esc(t(lang, 'requestReschedule'))}</button>
             </form>
           </div>`;
  const body = `<section class="card">
    <div class="card-head"><h2>${esc(booking.hostName || t(lang, 'bookingDetails'))}</h2>${badge(booking.status)}</div>
    <dl class="details">
      <dt>${esc(t(lang, 'start'))}</dt><dd>${fmtDate(booking.startAt, lang, timezone)}</dd>
      <dt>${esc(t(lang, 'end'))}</dt><dd>${fmtDate(booking.endAt, lang, timezone)}</dd>
      <dt>${esc(t(lang, 'note'))}</dt><dd>${esc(booking.note || '—')}</dd>
      <dt>${esc(t(lang, 'reference'))}</dt><dd class="mono">${esc(booking.id)}</dd>
    </dl>
    ${rescheduleBlock}
    <div class="card-actions">
      <a class="btn btn-ghost" href="/buyer/bookings">${esc(t(lang, 'backToBookings'))}</a>
      ${
        booking.hostSlug
          ? `<a class="btn btn-ghost" href="/u/${esc(booking.hostSlug)}">${esc(t(lang, 'viewFreelancer'))}</a>`
          : ''
      }
      ${
        booking.status !== 'cancelled'
          ? `<form method="POST" action="/buyer/bookings/${esc(booking.id)}/cancel">
               <input type="hidden" name="csrf" value="${esc(csrf)}">
               <button class="btn btn-danger" type="submit">${esc(t(lang, 'cancelBooking'))}</button>
             </form>`
          : ''
      }
    </div>
  </section>`;
  return layout({
    title: t(lang, 'bookingDetails'),
    buyer,
    csrf,
    active: 'bookings',
    body,
    message,
    lang,
  });
}

export function renderNotifications({ buyer, csrf, notifications = [], lang = 'en' }) {
  const rows = notifications.length
    ? notifications
        .map((n) => {
          const params = n.params || {};
          const title = t(lang, n.titleKey || 'notifications', params);
          const body = t(lang, n.bodyKey || 'noNotifications', params);
          return `<a class="list-row notification${n.read ? '' : ' unread'}" href="${esc(n.link || '/buyer')}">
            <div><strong>${esc(title)}</strong><span class="muted">${esc(body)}</span>
              <span class="muted">${fmtDate(n.createdAt, lang, buyer?.timezone)}</span></div>
            ${n.read ? '' : '<span class="dot"></span>'}
          </a>`;
        })
        .join('')
    : `<p class="empty">${esc(t(lang, 'noNotifications'))}</p>`;
  const body = `<section class="card">${rows}</section>`;
  return layout({
    title: t(lang, 'notifications'),
    buyer,
    csrf,
    active: 'notifications',
    body,
    lang,
  });
}

export function renderCalls({ buyer, csrf, calls = [], lang = 'en' }) {
  const rows = calls.length
    ? calls
        .map(
          (c) => `<div class="list-row">
            <div><strong>${esc(c.label)}</strong>
              <span class="muted">${esc(c.source === 'browser' ? t(lang, 'browserCall') : t(lang, 'appCall'))} · ${fmtDate(c.startedAt, lang, buyer?.timezone)}</span></div>
            <div class="row-actions"><span>${duration(c.durationSeconds)}</span>${badge(c.status)}</div>
          </div>`
        )
        .join('')
    : `<p class="empty">${esc(t(lang, 'noCalls'))}</p>`;
  const body = `<section class="card">${rows}</section>`;
  return layout({ title: t(lang, 'callsHistory'), buyer, csrf, active: 'calls', body, lang });
}

export function renderReceipts({ buyer, csrf, receipts = [], lang = 'en' }) {
  const rows = receipts.length
    ? receipts
        .map(
          (r) => `<tr>
            <td>${fmtDate(r.createdAt, lang, buyer?.timezone)}</td>
            <td><strong>${esc(r.label)}</strong><br><span class="muted">${esc(r.reference || '')}</span></td>
            <td>${money(r.amount, r.currency)}</td>
            <td>${badge(r.status)}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="empty">${esc(t(lang, 'noReceipts'))}</td></tr>`;
  const body = `<section class="card">
    <table class="table">
      <thead><tr><th>${esc(t(lang, 'date'))}</th><th>${esc(t(lang, 'description'))}</th><th>${esc(t(lang, 'amount'))}</th><th>${esc(t(lang, 'status'))}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
  return layout({ title: t(lang, 'receipts'), buyer, csrf, active: 'receipts', body, lang });
}

export function renderSupport({ buyer, csrf, threads = [], message = '', lang = 'en' }) {
  const rows = threads.length
    ? threads
        .map(
          (ticket) => `<a class="list-row" href="/buyer/support/${esc(ticket.id)}">
            <div><strong>${esc(ticket.subject)}</strong>
              <span class="muted">${esc(t(lang, ticket.category || 'other'))} · ${fmtDate(ticket.lastMessageAt || ticket.createdAt, lang, buyer?.timezone)}</span></div>
            ${badge(ticket.status)}
          </a>`
        )
        .join('')
    : `<p class="empty">${esc(t(lang, 'noThreads'))}</p>`;

  const body = `<div class="grid-2">
    <section class="card">
      <h2>${esc(t(lang, 'yourThreads'))}</h2>
      <div class="stack">${rows}</div>
    </section>
    <section class="card">
      <h2>${esc(t(lang, 'newThread'))}</h2>
      <form method="POST" action="/buyer/support" class="form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <label>${esc(t(lang, 'subject'))}</label>
        <input name="subject" maxlength="120" required>
        <label>${esc(t(lang, 'category'))}</label>
        <select name="category">
          <option value="booking">${esc(t(lang, 'booking'))}</option>
          <option value="payment">${esc(t(lang, 'payment'))}</option>
          <option value="call">${esc(t(lang, 'call'))}</option>
          <option value="account">${esc(t(lang, 'account'))}</option>
          <option value="other">${esc(t(lang, 'other'))}</option>
        </select>
        <label>${esc(t(lang, 'message'))}</label>
        <textarea name="message" rows="5" maxlength="4000" required></textarea>
        <button class="btn btn-primary" type="submit">${esc(t(lang, 'sendToSupport'))}</button>
      </form>
    </section>
  </div>`;
  return layout({ title: t(lang, 'support'), buyer, csrf, active: 'support', body, message, lang });
}

export function renderSupportThread({ buyer, csrf, thread, messages = [], lang = 'en' }) {
  const items = messages
    .map(
      (m) => `<div class="message ${m.senderRole === 'admin' ? 'message-admin' : ''}">
        <div class="message-meta">${esc(m.senderRole === 'admin' ? 'Livocal support' : 'You')} · ${fmtDate(m.createdAt, lang, buyer?.timezone)}</div>
        <div class="message-body">${esc(m.body)}</div>
      </div>`
    )
    .join('');
  const body = `<section class="card">
    <div class="card-head"><h2>${esc(thread.subject)}</h2>${badge(thread.status)}</div>
    <div class="stack">${items || `<p class="empty">${esc(t(lang, 'noThreads'))}</p>`}</div>
    ${thread.status === 'resolved' ? `<p class="muted">${esc(t(lang, 'resolved'))} — reply to reopen.</p>` : ''}
    <form method="POST" action="/buyer/support/${esc(thread.id)}/messages" class="form">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <label>${esc(t(lang, 'reply'))}</label>
      <textarea name="message" rows="4" maxlength="4000" required></textarea>
      <button class="btn btn-primary" type="submit">${esc(t(lang, 'reply'))}</button>
    </form>
    <a class="btn btn-ghost" href="/buyer/support">${esc(t(lang, 'backToSupport'))}</a>
  </section>`;
  return layout({ title: thread.subject, buyer, csrf, active: 'support', body, lang });
}

const EMAIL_LABELS = {
  en: 'Email (optional)',
  bn: 'ইমেইল (ঐচ্ছিক)',
  hi: 'ईमेल (वैकल्पिक)',
  ar: 'البريد الإلكتروني (اختياري)',
  es: 'Correo electrónico (opcional)',
  fr: 'E-mail (facultatif)',
  de: 'E-Mail (optional)',
};

export function renderBuyerProfile({ buyer, csrf, message = '', error = '', lang = 'en' }) {
  const body = `<section class="card narrow">
    <h2>${esc(t(lang, 'profileTitle'))}</h2>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <form method="POST" action="/buyer/profile" class="form">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <label>${esc(t(lang, 'displayName'))}</label>
      <input name="displayName" value="${esc(buyer.displayName || '')}" maxlength="80" required>
      <label>${esc(EMAIL_LABELS[lang] || EMAIL_LABELS.en)}</label>
      <input name="email" type="email" value="${esc(buyer.email || '')}" maxlength="120" autocomplete="email">
      <label>${esc(t(lang, 'language'))}</label>
      <select name="language">
        ${buyerLangOptions(lang).replace(
          /<option value="([a-z]{2})"/g,
          '<option value="$1"'
        )}
      </select>
      <label>${esc(t(lang, 'timezone'))}</label>
      <input name="timezone" value="${esc(buyer.timezone || 'Asia/Dhaka')}" maxlength="64">
      <button class="btn btn-primary" type="submit">${esc(t(lang, 'saveProfile'))}</button>
    </form>
    <p class="hint">${esc(t(lang, 'phoneVerified'))}</p>
  </section>`;
  return layout({ title: t(lang, 'profile'), buyer, csrf, active: 'profile', body, message, lang });
}
