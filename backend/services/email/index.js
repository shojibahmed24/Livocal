/**
 * Transactional email via Resend. When RESEND_API_KEY is absent every send is
 * a no-op, so booking and payment flows never depend on email being set up.
 */

import { emailCopy, normalizeLocale } from './copy.js';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://livocal.app').replace(
  /\/+$/,
  ''
);

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || '').trim());
}

export function emailConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim()
  );
}

export function emailStatus() {
  const keyConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
  const fromConfigured = Boolean(process.env.EMAIL_FROM?.trim());
  return {
    provider: 'resend',
    configured: keyConfigured && fromConfigured,
    keyConfigured,
    fromConfigured,
    from: fromConfigured ? 'configured' : '',
  };
}

export async function sendEmail({
  to,
  subject,
  html,
  text = '',
  tag = 'transactional',
  fetchImpl = fetch,
}) {
  const recipient = String(to || '').trim();
  if (!isEmail(recipient)) return { ok: false, reason: 'invalid_recipient' };
  if (!emailConfigured()) return { ok: false, reason: 'not_configured' };
  try {
    const res = await fetchImpl(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM.trim(),
        to: [recipient],
        subject,
        html,
        text: text || subject,
        ...(process.env.EMAIL_REPLY_TO?.trim()
          ? { reply_to: process.env.EMAIL_REPLY_TO.trim() }
          : {}),
        tags: [{ name: 'type', value: String(tag).slice(0, 40) }],
      }),
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.text();
    if (!res.ok) {
      console.warn('[Email] Resend rejected:', res.status, body.slice(0, 200));
      return { ok: false, reason: `http_${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[Email] send failed:', err.message);
    return { ok: false, reason: 'network' };
  }
}

/**
 * Sends at most once for a dedupe key. Used for booking/support events that can
 * be retried by the client or the host app.
 */
export async function sendEmailOnce({
  firestore,
  dedupeKey,
  ...options
}) {
  if (!firestore || !dedupeKey) return sendEmail(options);
  const ref = firestore.collection('email_log').doc(dedupeKey);
  try {
    await ref.create({
      dedupeKey,
      to: options.to,
      subject: options.subject,
      status: 'sending',
      createdAt: new Date().toISOString(),
    });
  } catch (_) {
    const existing = ref.get ? await ref.get().catch(() => null) : null;
    const data = existing?.exists ? existing.data() || {} : {};
    if (data.status !== 'failed') {
      return { ok: false, skipped: 'duplicate' };
    }
    // A previous provider failure may be retried once the event is repeated.
    await ref
      .set(
        { status: 'sending', updatedAt: new Date().toISOString() },
        { merge: true }
      )
      .catch(() => {});
  }
  const result = await sendEmail(options);
  await ref
    .set(
      {
        status: result.ok ? 'sent' : 'failed',
        reason: result.reason || '',
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    )
    .catch(() => {});
  return result;
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function layout(title, intro, rows = [], cta = '', locale = 'en') {
  const copy = emailCopy(locale);
  const details = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${esc(
          label
        )}</td><td style="padding:4px 0;font-weight:600">${esc(value)}</td></tr>`
    )
    .join('');
  return `<!doctype html><html lang="${normalizeLocale(locale)}" dir="${copy.dir}"><body style="margin:0;background:#f6f8fb;font-family:Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:24px auto;background:#fff;border-radius:14px;padding:28px">
    <div style="font-size:13px;font-weight:800;letter-spacing:1px;color:#10b981">LIVOCAL</div>
    <h1 style="font-size:21px;margin:12px 0 8px">${esc(title)}</h1>
    <p style="font-size:14px;line-height:1.6;color:#334155">${esc(intro)}</p>
    ${details ? `<table style="font-size:13px;margin:14px 0">${details}</table>` : ''}
    ${
      cta
        ? `<p style="margin-top:20px"><a href="${esc(
            cta
          )}" style="background:#10b981;color:#04110d;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:700;font-size:13px">${esc(
            copy.open
          )}</a></p>`
        : ''
    }
    <p style="font-size:11px;color:#94a3b8;margin-top:24px">${esc(copy.footer)}</p>
  </div></body></html>`;
}

function fill(text, values) {
  return String(text || '').replace(/\{(\w+)\}/g, (_, key) =>
    values[key] == null ? '' : String(values[key])
  );
}

export function waitlistEmail(locale = 'en') {
  const bn = normalizeLocale(locale) === 'bn';
  return {
    subject: bn ? 'Livocal waitlist-এ আপনি আছেন' : "You're on the Livocal waitlist",
    html: layout(
      bn ? 'আপনি waitlist-এ আছেন' : "You're on the waitlist",
      bn
        ? 'ধন্যবাদ। Livocal চালু হলে আমরা আপনার এই ইমেইলে জানাব।'
        : 'Thanks for signing up. We will email you as soon as Livocal is ready.',
      [],
      `${BASE_URL}/`,
      locale
    ),
    text: bn
      ? 'Livocal waitlist-এ যোগ দেওয়ার জন্য ধন্যবাদ।'
      : 'Thanks for joining the Livocal waitlist.',
  };
}

export function bookingEmail({ kind, hostName, startAt, link, locale = 'en' }) {
  const copy = emailCopy(locale);
  const selected = copy.booking[kind] || copy.booking.request;
  const host = hostName || 'Livocal';
  const when = startAt ? new Date(startAt).toUTCString() : '';
  const tag = {
    request: 'booking_request',
    confirmed: 'booking_confirmed',
    cancelled: 'booking_cancelled',
    rescheduled: 'booking_rescheduled',
    declined: 'booking_declined',
  }[kind] || 'booking_update';
  return {
    subject: selected.subject,
    html: layout(
      selected.title,
      fill(selected.intro, { host }),
      when ? [[copy.labels.time, when]] : [],
      link,
      locale
    ),
    text: `${selected.title}. ${fill(selected.intro, { host })} ${when}`,
    tag,
  };
}

export function supportReplyEmail({ subject, link, locale = 'en' }) {
  const copy = emailCopy(locale);
  return {
    subject: copy.support.subject,
    html: layout(
      copy.support.title,
      fill(copy.support.intro, { subject: subject || 'Support' }),
      [],
      link,
      locale
    ),
    text: fill(copy.support.intro, { subject: subject || 'Support' }),
    tag: 'support_reply',
  };
}

export function paymentReceiptEmail({
  minutes,
  amount,
  currency = 'BDT',
  method = '',
  reference = '',
  locale = 'en',
}) {
  const copy = emailCopy(locale);
  const rows = [
    [copy.labels.minutes, `${minutes || 0} min`],
    [copy.labels.amount, `${currency} ${amount || 0}`],
    [copy.labels.method, method],
    [copy.labels.reference, reference],
  ].filter(([, value]) => value);
  return {
    subject: copy.payment.subject,
    html: layout(copy.payment.title, copy.payment.intro, rows, '', locale),
    text: `${copy.payment.title}. ${copy.payment.intro}`,
    tag: 'payment_receipt',
  };
}

export function rechargeReceiptEmail({
  minutes,
  amount = 0,
  currency = 'BDT',
  method = 'Livocal',
  reference = '',
  trial = false,
  locale = 'en',
}) {
  const copy = emailCopy(locale);
  const chosen = trial ? copy.trial : copy.recharge;
  const rows = trial
    ? [[copy.labels.minutes, `${minutes || 20} min`]]
    : [
        [copy.labels.minutes, `${minutes || 0} min`],
        ...(Number(amount) > 0
          ? [[copy.labels.amount, `${currency} ${amount}`]]
          : []),
        [copy.labels.method, method],
        [copy.labels.reference, reference],
      ].filter(([, value]) => value);
  return {
    subject: chosen.subject,
    html: layout(chosen.title, chosen.intro, rows, '', locale),
    text: `${chosen.title}. ${chosen.intro}`,
    tag: trial ? 'trial_receipt' : 'recharge_receipt',
  };
}

export function bookingReminderEmail({ hostName, startAt, link, locale = 'en' }) {
  const copy = emailCopy(locale);
  const host = hostName || 'Livocal';
  const when = startAt ? new Date(startAt).toUTCString() : '';
  return {
    subject: copy.reminder.subject,
    html: layout(
      copy.reminder.title,
      fill(copy.reminder.intro, { host }),
      when ? [[copy.labels.time, when]] : [],
      link,
      locale
    ),
    text: `${copy.reminder.title}. ${fill(copy.reminder.intro, { host })} ${when}`,
    tag: 'booking_reminder',
  };
}

export async function buyerContact(firestore, uid) {
  if (!firestore || !uid) return { email: '', locale: 'en' };
  let email = '';
  let locale = 'en';
  try {
    const buyer = await firestore.collection('buyers').doc(uid).get();
    const data = buyer.exists ? buyer.data() || {} : {};
    if (isEmail(data.email)) {
      email = String(data.email).trim().toLowerCase();
    }
    if (data.language) locale = normalizeLocale(data.language);
  } catch (_) {}
  if (!email) {
    try {
      const user = await firestore.collection('users').doc(uid).get();
      if (user.exists) {
        const data = user.data() || {};
        if (data.spokenLanguage) locale = normalizeLocale(data.spokenLanguage);
      }
    } catch (_) {}
  }
  return { email, locale };
}

export async function buyerEmail(firestore, uid) {
  return (await buyerContact(firestore, uid)).email;
}

export function publicUrl(path) {
  return `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
