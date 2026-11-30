/**
 * SMS providers for phone OTP.
 *
 * - Bangladesh (+880): SMS Bangladesh OTP endpoint (cheap local termination).
 * - Everywhere else: Twilio Programmable SMS.
 *
 * Credentials stay in environment variables and are never logged. The SMS
 * Bangladesh API only supports GET query parameters, so this module never
 * logs the request URL.
 */

const SMSBD_ENDPOINT = 'https://panel.smsbangladesh.com/otp';

export function smsBangladeshConfig() {
  return {
    user: process.env.SMSBD_USER?.trim() || '',
    password: process.env.SMSBD_PASSWORD?.trim() || '',
    senderId: process.env.SMSBD_SENDER_ID?.trim() || '',
  };
}

export function smsBangladeshConfigured() {
  const cfg = smsBangladeshConfig();
  // Non-masking OTP does not need a sender ID; the panel assigns the route.
  return Boolean(cfg.user && cfg.password);
}

export async function sendSmsBangladesh(phone, text) {
  const cfg = smsBangladeshConfig();
  if (!cfg.user || !cfg.password) {
    throw new Error('SMS Bangladesh is not configured');
  }

  const params = new URLSearchParams({
    user: cfg.user,
    password: cfg.password,
    to: phone.replace(/^\+/, ''),
    text,
  });
  // Masking requires the approved mask name; non-masking must omit `from`.
  if (cfg.senderId) params.set('from', cfg.senderId);

  const res = await fetch(`${SMSBD_ENDPOINT}?${params.toString()}`, {
    method: 'GET',
    signal: AbortSignal.timeout(15000),
  });
  const raw = await res.text();
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    data = null;
  }

  if (!res.ok || !data || Number(data.success) !== 1) {
    const code = data?.response_code ?? res.status;
    const message = data?.message || 'SMS Bangladesh rejected the request';
    const err = new Error(`SMSBD ${code}: ${message}`);
    err.providerCode = code;
    err.providerMessage = message;
    throw err;
  }
  const delivery = String(data.status || '').toLowerCase();
  if (delivery && !['delivered', 'sent', 'success'].includes(delivery)) {
    throw new Error(`SMSBD delivery failed: ${delivery}`);
  }
  return data;
}

export function twilioConfig() {
  return {
    accountSid: process.env.TWILIO_ACCOUNT_SID?.trim() || '',
    authToken: process.env.TWILIO_AUTH_TOKEN?.trim() || '',
    messagingServiceSid:
      process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() || '',
    fromNumber: process.env.TWILIO_FROM_NUMBER?.trim() || '',
  };
}

export function twilioConfigured() {
  const cfg = twilioConfig();
  return Boolean(
    cfg.accountSid &&
      cfg.authToken &&
      (cfg.messagingServiceSid || cfg.fromNumber)
  );
}

export async function sendTwilioSms(phone, text) {
  const cfg = twilioConfig();
  if (
    !cfg.accountSid ||
    !cfg.authToken ||
    (!cfg.messagingServiceSid && !cfg.fromNumber)
  ) {
    throw new Error('Twilio is not configured');
  }

  const body = new URLSearchParams({
    To: phone,
    Body: text,
  });
  if (cfg.messagingServiceSid) {
    body.set('MessagingServiceSid', cfg.messagingServiceSid);
  } else {
    body.set('From', cfg.fromNumber);
  }

  const auth = Buffer.from(
    `${cfg.accountSid}:${cfg.authToken}`,
    'utf8'
  ).toString('base64');

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      cfg.accountSid
    )}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(20000),
    }
  );

  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    data = null;
  }

  if (!res.ok || data?.error_code) {
    const code = data?.code || data?.error_code || res.status;
    const message = data?.message || 'Twilio rejected the request';
    throw new Error(`Twilio ${code}: ${message}`);
  }
  return data;
}
