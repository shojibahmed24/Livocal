import crypto from 'crypto';

export const ADMIN_SESSION_COOKIE = 'livocal_admin_session';
export const ADMIN_CSRF_COOKIE = 'livocal_admin_csrf';
export const DEFAULT_ADMIN_SESSION_HOURS = 8;

const SESSION_VERSION = 'v1';
const SESSION_SECRET_ENV =
  process.env.ADMIN_SESSION_SECRET?.trim() ||
  process.env.ADMIN_SECRET?.trim() ||
  '';
const SESSION_SECRET = SESSION_SECRET_ENV || crypto.randomBytes(32).toString('base64url');
export const ADMIN_SESSION_CONFIGURED = Boolean(
  process.env.ADMIN_SESSION_SECRET?.trim()
);

if (!process.env.ADMIN_SESSION_SECRET?.trim()) {
  console.warn(
    '[AdminSession] ADMIN_SESSION_SECRET is not set; falling back to ADMIN_SECRET. Set a dedicated value in production.'
  );
}

function hmac(value) {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(value)
    .digest('base64url');
}

export function sessionTtlSeconds() {
  const hours = Number(process.env.ADMIN_SESSION_TTL_HOURS || DEFAULT_ADMIN_SESSION_HOURS);
  return Math.max(1, Math.min(24, Number.isFinite(hours) ? hours : 8)) * 3600;
}

export function createAdminSession(uid = 'admin') {
  const exp = Date.now() + sessionTtlSeconds() * 1000;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `${SESSION_VERSION}.${exp}.${nonce}.${uid}`;
  return `${payload}.${hmac(payload)}`;
}

export function verifyAdminSession(token) {
  const raw = String(token || '');
  const parts = raw.split('.');
  if (parts.length !== 5) return null;
  const [version, expRaw, nonce, uid, sig] = parts;
  if (version !== SESSION_VERSION) return null;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  const payload = `${version}.${expRaw}.${nonce}.${uid}`;
  const expected = hmac(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { uid, exp };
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

function cookieSecure(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

export function setAdminSessionCookie(req, res, token) {
  const maxAge = sessionTtlSeconds();
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function clearAdminSessionCookie(req, res) {
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function createCsrfToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function setCsrfCookie(req, res, token) {
  // Double-submit cookie: readable by admin pages, verified against the
  // hidden form field or x-csrf-token header on /api/admin requests.
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_CSRF_COOKIE}=${token}; Path=/; SameSite=Strict; Max-Age=${sessionTtlSeconds()}${cookieSecure(req) ? '; Secure' : ''}`
  );
}

export function verifyCsrf(req, submitted) {
  const cookie = readCookie(req, ADMIN_CSRF_COOKIE);
  if (!cookie || !submitted) return false;
  const a = Buffer.from(String(cookie));
  const b = Buffer.from(String(submitted));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
