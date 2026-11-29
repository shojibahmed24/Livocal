import crypto from 'crypto';

export const BUYER_SESSION_COOKIE = 'livocal_buyer_session';
export const BUYER_PENDING_COOKIE = 'livocal_buyer_pending';
export const BUYER_CSRF_COOKIE = 'livocal_buyer_csrf';
export const BUYER_LANG_COOKIE = 'livocal_buyer_lang';

const SESSION_VERSION = 'v1';
const SESSION_SECRET_ENV =
  process.env.BUYER_SESSION_SECRET?.trim() ||
  process.env.OTP_SECRET?.trim() ||
  '';
const SESSION_SECRET =
  SESSION_SECRET_ENV || crypto.randomBytes(32).toString('base64url');
export const BUYER_SESSION_CONFIGURED = Boolean(
  process.env.BUYER_SESSION_SECRET?.trim()
);

if (!process.env.BUYER_SESSION_SECRET?.trim()) {
  console.warn(
    '[BuyerSession] BUYER_SESSION_SECRET is not set; using OTP_SECRET or an ephemeral secret. Set a dedicated value in production.'
  );
}

function hmac(value) {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(value)
    .digest('base64url');
}

function timingSafe(a, b) {
  const aBuf = Buffer.from(String(a));
  const bBuf = Buffer.from(String(b));
  return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
}

function sessionDays() {
  const days = Number(process.env.BUYER_SESSION_TTL_DAYS || 7);
  return Math.max(1, Math.min(30, Number.isFinite(days) ? days : 7));
}

function cookieSecure(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

export function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return '';
}

export function createBuyerSession(uid, version = 1) {
  const exp = Date.now() + sessionDays() * 24 * 60 * 60 * 1000;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `${SESSION_VERSION}.${exp}.${nonce}.${uid}.${Number(version) || 1}`;
  return `${payload}.${hmac(payload)}`;
}

export function verifyBuyerSession(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 6) return null;
  const [version, expRaw, nonce, uid, sessionVersion, sig] = parts;
  if (version !== SESSION_VERSION) return null;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  if (
    !timingSafe(
      sig,
      hmac(`${version}.${expRaw}.${nonce}.${uid}.${sessionVersion}`)
    )
  ) {
    return null;
  }
  return {
    uid,
    exp,
    version: Number(sessionVersion) || 1,
  };
}

export function setBuyerSessionCookie(req, res, token) {
  const maxAge = sessionDays() * 24 * 60 * 60;
  res.append(
    'Set-Cookie',
    `${BUYER_SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function clearBuyerSessionCookie(req, res) {
  res.append(
    'Set-Cookie',
    `${BUYER_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function createPendingLogin(phone, next = '') {
  const exp = Date.now() + 10 * 60 * 1000;
  const nonce = crypto.randomBytes(8).toString('base64url');
  const phoneEnc = Buffer.from(String(phone)).toString('base64url');
  const nextEnc = Buffer.from(String(next || '')).toString('base64url');
  const payload = `${SESSION_VERSION}.${exp}.${nonce}.${phoneEnc}.${nextEnc}`;
  return `${payload}.${hmac(payload)}`;
}

export function readPendingLogin(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 6) return null;
  const [version, expRaw, nonce, phoneEnc, nextEnc, sig] = parts;
  if (version !== SESSION_VERSION) return null;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  if (
    !timingSafe(
      sig,
      hmac(`${version}.${expRaw}.${nonce}.${phoneEnc}.${nextEnc}`)
    )
  ) {
    return null;
  }
  try {
    return {
      phone: Buffer.from(phoneEnc, 'base64url').toString('utf8'),
      next: Buffer.from(nextEnc, 'base64url').toString('utf8'),
    };
  } catch (_) {
    return null;
  }
}

export function setPendingLoginCookie(req, res, token) {
  res.append(
    'Set-Cookie',
    `${BUYER_PENDING_COOKIE}=${token}; Path=/buyer; HttpOnly; SameSite=Lax; Max-Age=600${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function clearPendingLoginCookie(req, res) {
  res.append(
    'Set-Cookie',
    `${BUYER_PENDING_COOKIE}=; Path=/buyer; HttpOnly; SameSite=Lax; Max-Age=0${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function createCsrfToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function setCsrfCookie(req, res, token) {
  res.append(
    'Set-Cookie',
    `${BUYER_CSRF_COOKIE}=${token}; Path=/; SameSite=Lax; Max-Age=604800${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function verifyCsrf(req, submitted) {
  const cookie = readCookie(req, BUYER_CSRF_COOKIE);
  if (!cookie || !submitted) return false;
  return timingSafe(cookie, submitted);
}

export function buyerCsrfToken(req, res) {
  const existing = readCookie(req, BUYER_CSRF_COOKIE);
  if (existing) return existing;
  const token = createCsrfToken();
  setCsrfCookie(req, res, token);
  return token;
}

export function setBuyerLangCookie(req, res, lang) {
  res.append(
    'Set-Cookie',
    `${BUYER_LANG_COOKIE}=${encodeURIComponent(lang)}; Path=/; SameSite=Lax; Max-Age=31536000${cookieSecure(req) ? '; Secure' : ''}`
  );
}

