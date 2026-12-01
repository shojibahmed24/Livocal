/**
 * Transactional email via Resend. When RESEND_API_KEY is absent every send is
 * a no-op, so booking and payment flows never depend on email being set up.
 */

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

function layout(title, intro, rows = [], cta = '') {
  const details = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${esc(
          label
        )}</td><td style="padding:4px 0;font-weight:600">${esc(value)}</td></tr>`
    )
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#f6f8fb;font-family:Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:24px auto;background:#fff;border-radius:14px;padding:28px">
    <div style="font-size:13px;font-weight:800;letter-spacing:1px;color:#10b981">LIVOCAL</div>
    <h1 style="font-size:21px;margin:12px 0 8px">${esc(title)}</h1>
    <p style="font-size:14px;line-height:1.6;color:#334155">${esc(intro)}</p>
    ${details ? `<table style="font-size:13px;margin:14px 0">${details}</table>` : ''}
    ${
      cta
        ? `<p style="margin-top:20px"><a href="${esc(
            cta
          )}" style="background:#10b981;color:#04110d;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:700;font-size:13px">Open Livocal</a></p>`
        : ''
    }
    <p style="font-size:11px;color:#94a3b8;margin-top:24px">This is a transactional message about your Livocal activity.</p>
  </div></body></html>`;
}

export function waitlistEmail(locale = 'en') {
  const bn = locale === 'bn';
  return {
    subject: bn ? 'Livocal waitlist-এ আপনি আছেন' : "You're on the Livocal waitlist",
    html: layout(
      bn ? 'আপনি waitlist-এ আছেন' : "You're on the waitlist",
      bn
        ? 'ধন্যবাদ। Livocal চালু হলে আমরা আপনার এই ইমেইলে জানাব।'
        : 'Thanks for signing up. We will email you as soon as Livocal is ready.',
      [],
      `${BASE_URL}/`
    ),
    text: bn
      ? 'Livocal waitlist-এ যোগ দেওয়ার জন্য ধন্যবাদ।'
      : 'Thanks for joining the Livocal waitlist.',
  };
}

export function bookingEmail({ kind, hostName, startAt, link }) {
  const when = startAt ? new Date(startAt).toUTCString() : '';
  const copy = {
    request: {
      subject: 'Booking request received',
      title: 'Your booking request is in',
      intro: `${hostName || 'The freelancer'} received your request. They will confirm it in the app.`,
      tag: 'booking_request',
    },
    confirmed: {
      subject: 'Booking confirmed',
      title: 'Your booking is confirmed',
      intro: `${hostName || 'The freelancer'} confirmed your booking.`,
      tag: 'booking_confirmed',
    },
    cancelled: {
      subject: 'Booking cancelled',
      title: 'Your booking was cancelled',
      intro: `${hostName || 'The freelancer'} cancelled this booking.`,
      tag: 'booking_cancelled',
    },
    rescheduled: {
      subject: 'New booking time',
      title: 'Your booking time changed',
      intro: `${hostName || 'The freelancer'} approved the new time.`,
      tag: 'booking_rescheduled',
    },
    declined: {
      subject: 'Reschedule request declined',
      title: 'The new time was declined',
      intro: `${hostName || 'The freelancer'} kept the original booking time.`,
      tag: 'booking_declined',
    },
  }[kind] || {
    subject: 'Booking update',
    title: 'Booking update',
    intro: 'There is an update to your booking.',
    tag: 'booking_update',
  };
  return {
    subject: copy.subject,
    html: layout(copy.title, copy.intro, when ? [['Time (UTC)', when]] : [], link),
    text: `${copy.title}. ${copy.intro} ${when}`,
    tag: copy.tag,
  };
}

export function supportReplyEmail({ subject, link }) {
  return {
    subject: 'Livocal support replied',
    html: layout(
      'Support replied',
      `There is a new reply about "${subject || 'Support'}".`,
      [],
      link
    ),
    text: 'Livocal support replied to your support thread.',
    tag: 'support_reply',
  };
}

export async function buyerEmail(firestore, uid) {
  if (!firestore || !uid) return '';
  try {
    const snap = await firestore.collection('buyers').doc(uid).get();
    const email = snap.exists ? snap.data()?.email : '';
    return isEmail(email) ? String(email).trim().toLowerCase() : '';
  } catch (_) {
    return '';
  }
}

export function publicUrl(path) {
  return `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
