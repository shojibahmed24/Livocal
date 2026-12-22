import crypto from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';
import {
  sendSmsBangladesh,
  sendTwilioSms,
  smsBangladeshConfigured,
  twilioConfigured,
} from './providers.js';
import { upsertPhoneIndex } from '../phone_index.js';

export const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_SENDS_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_COLLECTION = 'otp_codes';
const OTP_QUOTA_COLLECTION = 'otp_quota';
const OTP_DAILY_GLOBAL_LIMIT = Math.max(
  100,
  Number(process.env.OTP_DAILY_GLOBAL_LIMIT || 1000)
);
let lastBdErrorCode = '';

const OTP_SECRET_ENV = process.env.OTP_SECRET?.trim() || '';
// Ephemeral fallback keeps the API usable before the owner sets OTP_SECRET;
// in-flight codes stop working after a restart, which is acceptable for a
// 5-minute code. Set OTP_SECRET in production.
const OTP_SECRET =
  OTP_SECRET_ENV || crypto.randomBytes(32).toString('base64url');

if (!OTP_SECRET_ENV) {
  console.warn(
    '[OTP] OTP_SECRET is not configured; using an ephemeral secret. Set OTP_SECRET before production.'
  );
}

function otpError(code, status, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  Object.assign(err, extra);
  return err;
}

function hmac(value) {
  return crypto.createHmac('sha256', OTP_SECRET).update(value).digest('hex');
}

function phoneDocId(phone) {
  return hmac(`phone:${phone}`);
}

function hashCode(phone, code) {
  return hmac(`code:${phone}:${code}`);
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/** E.164 normalizer that also accepts BD local `01...` numbers. */
export function normalizePhone(raw) {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('8800')) digits = `880${digits.slice(4)}`;
  if (digits.length === 11 && digits.startsWith('0') && /^01[3-9]/.test(digits)) {
    digits = `880${digits.slice(1)}`;
  }
  if (digits.length < 8 || digits.length > 15) return null;
  if (digits.startsWith('0')) return null;
  const phone = `+${digits}`;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

export function providerForPhone(phone) {
  return phone.startsWith('+880') ? 'smsbd' : 'twilio';
}

export function otpStatus() {
  return {
    secretConfigured: Boolean(OTP_SECRET_ENV),
    bdConfigured: smsBangladeshConfigured(),
    globalConfigured: twilioConfigured(),
    bdProvider: 'smsbangladesh',
    globalProvider: 'twilio',
    bdLastErrorCode: lastBdErrorCode,
  };
}

function providerConfigured(provider) {
  return provider === 'smsbd'
    ? smsBangladeshConfigured()
    : twilioConfigured();
}

async function deliver(provider, phone, text) {
  if (provider === 'smsbd') return sendSmsBangladesh(phone, text);
  return sendTwilioSms(phone, text);
}

export async function sendOtp({
  firestore,
  phone: rawPhone,
  now = Date.now(),
  deliver: deliverFn = deliver,
}) {
  if (!firestore) {
    throw otpError('OTP_UNAVAILABLE', 503, 'OTP service is unavailable');
  }
  const phone = normalizePhone(rawPhone);
  if (!phone) {
    throw otpError(
      'INVALID_PHONE',
      400,
      'Enter a valid phone number with the country code.'
    );
  }

  const provider = providerForPhone(phone);
  if (!providerConfigured(provider)) {
    throw otpError(
      'OTP_PROVIDER_NOT_CONFIGURED',
      503,
      provider === 'smsbd'
        ? 'Bangladesh SMS is not configured yet.'
        : 'International SMS is not configured yet.'
    );
  }

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const codeHash = hashCode(phone, code);
  const docId = phoneDocId(phone);
  const ref = firestore.collection(OTP_COLLECTION).doc(docId);
  const day = new Date(now).toISOString().slice(0, 10);
  const quotaRef = firestore.collection(OTP_QUOTA_COLLECTION).doc(day);

  // Validate cooldown/hourly limits and reserve a durable daily quota slot in
  // one transaction, before sending any SMS. A failed delivery rolls the quota
  // slot back so provider outages do not silently exhaust the global budget.
  await firestore.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const quotaSnap = await tx.get(quotaRef);
    const data = snap.exists ? snap.data() || {} : null;
    const lastSentAt = data?.lastSentAt?.toMillis?.() || 0;
    if (lastSentAt && now - lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      const retryAfter = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (now - lastSentAt)) / 1000
      );
      throw otpError(
        'OTP_RATE_LIMIT',
        429,
        `Wait ${retryAfter}s before requesting another code.`,
        { retryAfter }
      );
    }

    const windowStart = data?.windowStart?.toMillis?.() || 0;
    const sendsThisHour =
      windowStart && now - windowStart < 60 * 60 * 1000
        ? Number(data?.sends || 0)
        : 0;
    if (sendsThisHour >= OTP_MAX_SENDS_PER_HOUR) {
      throw otpError(
        'OTP_HOURLY_LIMIT',
        429,
        'Too many codes requested. Try again later.'
      );
    }

    const quotaData = quotaSnap.exists ? quotaSnap.data() || {} : {};
    const usedToday = Math.max(0, Number(quotaData.count || 0));
    if (usedToday >= OTP_DAILY_GLOBAL_LIMIT) {
      throw otpError(
        'OTP_DAILY_LIMIT',
        429,
        'Daily verification limit reached. Try again tomorrow.'
      );
    }

    tx.set(
      quotaRef,
      {
        day,
        count: usedToday + 1,
        expiresAt: Timestamp.fromMillis(now + 48 * 60 * 60 * 1000),
        updatedAt: Timestamp.fromMillis(now),
      },
      { merge: true }
    );
    tx.set(
      ref,
      {
        codeHash,
        expiresAt: Timestamp.fromMillis(now + OTP_TTL_MS),
        attempts: 0,
        sends: sendsThisHour + 1,
        windowStart:
          windowStart && now - windowStart < 60 * 60 * 1000
            ? data.windowStart
            : Timestamp.fromMillis(now),
        lastSentAt: Timestamp.fromMillis(now),
        provider,
        updatedAt: Timestamp.fromMillis(now),
      },
      { merge: true }
    );
  });

  const text = `Livocal verification code: ${code}. Valid 5 minutes. Never share it.`;
  try {
    await deliverFn(provider, phone, text);
    if (provider === 'smsbd') lastBdErrorCode = '';
  } catch (err) {
    if (provider === 'smsbd') {
      lastBdErrorCode = String(err.providerCode || 'unknown');
    }
    // Do not leave a code or reserved quota slot behind when the provider
    // rejected the message.
    try {
      await firestore.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists && snap.data()?.codeHash === codeHash) {
          tx.delete(ref);
        }
        const quotaSnap = await tx.get(quotaRef);
        if (quotaSnap.exists) {
          const used = Math.max(0, Number(quotaSnap.data()?.count || 0));
          if (used > 0) {
            tx.set(
              quotaRef,
              {
                count: used - 1,
                updatedAt: Timestamp.fromMillis(now),
              },
              { merge: true }
            );
          }
        }
      });
    } catch (_) {}
    throw otpError(
      'OTP_SEND_FAILED',
      502,
      'Could not send the code. Please try again.'
    );
  }

  return { expiresIn: Math.floor(OTP_TTL_MS / 1000), provider };
}

export async function otpDebugStatus(firestore, rawPhone) {
  if (!firestore) return null;
  const phone = normalizePhone(rawPhone);
  if (!phone) return { phone: '', exists: false };
  const snap = await firestore.collection(OTP_COLLECTION).doc(phoneDocId(phone)).get();
  if (!snap.exists) return { phone, exists: false };
  const data = snap.data() || {};
  return {
    phone,
    exists: true,
    expiresAt: data.expiresAt?.toDate?.().toISOString?.() || null,
    lastSentAt: data.lastSentAt?.toDate?.().toISOString?.() || null,
    attempts: Number(data.attempts || 0),
    provider: data.provider || '',
  };
}

/**
 * Validates and consumes an OTP without creating a Firebase custom token.
 * Used by account-number changes and any flow that needs proof of phone
 * ownership but must not sign the user in yet.
 */
export async function consumeOtp({ firestore, phone: rawPhone, code }) {
  if (!firestore) {
    throw otpError('OTP_UNAVAILABLE', 503, 'OTP service is unavailable');
  }
  const phone = normalizePhone(rawPhone);
  const cleanCode = String(code || '').trim();
  if (!phone || !/^\d{6}$/.test(cleanCode)) {
    throw otpError('OTP_INVALID', 400, 'Invalid or expired code.');
  }

  const ref = firestore.collection(OTP_COLLECTION).doc(phoneDocId(phone));
  const now = Date.now();
  let outcome = 'ok';

  await firestore.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      outcome = 'missing';
      return;
    }
    const data = snap.data() || {};
    const expiresAt = data.expiresAt?.toMillis?.() || 0;
    if (!expiresAt || expiresAt < now) {
      tx.delete(ref);
      outcome = 'expired';
      return;
    }
    const attempts = Number(data.attempts || 0);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      outcome = 'locked';
      return;
    }
    if (!safeEqualHex(data.codeHash, hashCode(phone, cleanCode))) {
      tx.update(ref, {
        attempts: attempts + 1,
        updatedAt: Timestamp.fromMillis(now),
      });
      outcome = 'invalid';
      return;
    }
    tx.delete(ref);
    outcome = 'ok';
  });

  if (outcome === 'missing' || outcome === 'expired') {
    throw otpError('OTP_EXPIRED', 400, 'Invalid or expired code.');
  }
  if (outcome === 'locked') {
    throw otpError(
      'OTP_LOCKED',
      429,
      'Too many attempts. Request a new code.'
    );
  }
  if (outcome === 'invalid') {
    throw otpError('OTP_INVALID', 400, 'Invalid or expired code.');
  }

  return phone;
}

export async function verifyOtp({ firestore, auth, phone: rawPhone, code }) {
  if (!firestore || !auth) {
    throw otpError('OTP_UNAVAILABLE', 503, 'OTP service is unavailable');
  }
  const phone = await consumeOtp({ firestore, phone: rawPhone, code });

  // Reuse an existing Firebase phone-auth UID so current chats/calls/wallet
  // data stay attached to the same account.
  let uid = '';
  try {
    const existing = await auth.getUserByPhoneNumber(phone);
    uid = existing.uid;
  } catch (err) {
    if (
      err.code !== 'auth/user-not-found' &&
      err.code !== 'auth/operation-not-allowed'
    ) {
      throw err;
    }
    const fallbackUid = `phone_${phone.slice(1)}`;
    try {
      const existingFallback = await auth.getUser(fallbackUid);
      uid = existingFallback.uid;
    } catch (fallbackErr) {
      if (fallbackErr.code !== 'auth/user-not-found') throw fallbackErr;
      try {
        await auth.createUser({ uid: fallbackUid, phoneNumber: phone });
        uid = fallbackUid;
      } catch (createErr) {
        if (
          createErr.code === 'auth/phone-number-already-exists' ||
          createErr.code === 'auth/uid-already-exists'
        ) {
          const again = await auth
            .getUserByPhoneNumber(phone)
            .catch(() => null);
          uid = again?.uid || fallbackUid;
        } else if (createErr.code === 'auth/operation-not-allowed') {
          // Phone provider is disabled in Firebase Console; a custom-token
          // user still works, and the deterministic UID keeps the account.
          await auth.createUser({ uid: fallbackUid });
          uid = fallbackUid;
        } else {
          throw createErr;
        }
      }
    }
  }

  const token = await auth.createCustomToken(uid);
  await upsertPhoneIndex({ firestore, phone, uid });
  const userDoc = await firestore.collection('users').doc(uid).get();
  return { token, uid, isNewUser: !userDoc.exists };
}

export async function cleanupExpiredOtps(firestore) {
  if (!firestore) return 0;
  try {
    const cutoff = Timestamp.fromMillis(Date.now() - OTP_TTL_MS * 2);
    const snap = await firestore
      .collection(OTP_COLLECTION)
      .where('expiresAt', '<', cutoff)
      .limit(100)
      .get();
    if (snap.empty) return 0;
    const batch = firestore.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    return snap.size;
  } catch (err) {
    console.warn('[OTP] cleanup failed:', err.message);
    return 0;
  }
}
