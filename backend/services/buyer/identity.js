import crypto from 'crypto';
import { normalizePhone } from '../otp/index.js';
import {
  BUYER_SESSION_COOKIE,
  readCookie,
  verifyBuyerSession,
} from './session.js';

const PEPPER =
  process.env.BUYER_PHONE_PEPPER?.trim() ||
  process.env.BUYER_SESSION_SECRET?.trim() ||
  process.env.OTP_SECRET?.trim() ||
  'livocal-buyer-phone-pepper';

export function normalizeBuyerPhone(raw) {
  return normalizePhone(raw);
}

export function hashPhone(phone) {
  return crypto
    .createHmac('sha256', PEPPER)
    .update(String(phone))
    .digest('hex');
}

export function phoneLast4(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.slice(-4);
}

export function buyerSession(req) {
  return verifyBuyerSession(readCookie(req, BUYER_SESSION_COOKIE));
}

export async function getBuyerProfile(firestore, uid) {
  if (!firestore || !uid) return null;
  try {
    const snap = await firestore.collection('buyers').doc(uid).get();
    if (!snap.exists) return null;
    return { id: uid, uid, ...(snap.data() || {}) };
  } catch (_) {
    return null;
  }
}

export async function ensureBuyerProfile(
  firestore,
  { uid, phone = '', timezone = '', language = '' }
) {
  if (!firestore || !uid) return null;
  const ref = firestore.collection('buyers').doc(uid);
  const snap = await ref.get();
  const normalized = normalizePhone(phone);
  const now = new Date().toISOString();

  if (!snap.exists) {
    let displayName = '';
    let avatarUrl = '';
    try {
      const userSnap = await firestore.collection('users').doc(uid).get();
      if (userSnap.exists) {
        const user = userSnap.data() || {};
        displayName = user.name || '';
        avatarUrl = user.avatarUrl || '';
      }
    } catch (_) {}
    const profile = {
      uid,
      displayName,
      avatarUrl,
      language: language || 'bn',
      timezone: timezone || 'Asia/Dhaka',
      phoneHash: normalized ? hashPhone(normalized) : '',
      phoneLast4: normalized ? phoneLast4(normalized) : '',
      sessionVersion: 1,
      createdAt: now,
      lastLoginAt: now,
    };
    await ref.set(profile);
    return { id: uid, ...profile };
  }

  const existing = snap.data() || {};
  const patch = { lastLoginAt: now };
  if (!existing.sessionVersion) patch.sessionVersion = 1;
  if (normalized && !existing.phoneHash) {
    patch.phoneHash = hashPhone(normalized);
    patch.phoneLast4 = phoneLast4(normalized);
  }
  if (timezone) patch.timezone = timezone;
  if (language) patch.language = language;
  await ref.set(patch, { merge: true });
  return { id: uid, ...existing, ...patch };
}

export async function resolveBuyer(req, firestore) {
  const session = buyerSession(req);
  if (!session) return null;
  const profile = await getBuyerProfile(firestore, session.uid);
  if (!profile) return { uid: session.uid, profile: null };
  const currentVersion = Number(profile.sessionVersion || 1);
  if (currentVersion !== Number(session.version || 1)) {
    return null;
  }
  return { uid: session.uid, profile };
}
