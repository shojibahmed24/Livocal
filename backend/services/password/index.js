import crypto from 'node:crypto';

/**
 * Phone + password credentials for Livocal.
 *
 * Passwords are never stored or logged in plain text. The hash format is
 * `scrypt$N$r$p$saltBase64$hashBase64` so the parameters can be upgraded later
 * without breaking existing accounts.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_MAX_ATTEMPTS = 5;
export const PASSWORD_LOCK_MS = 15 * 60 * 1000;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

function scryptAsync(password, salt, keylen, options) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

/** Returns { ok, reason } — reasons map to client-facing validation messages. */
export function validatePassword(password) {
  if (typeof password !== 'string') return { ok: false, reason: 'invalid' };
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, reason: 'too_short' };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, reason: 'too_long' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { ok: false, reason: 'weak' };
  }
  return { ok: true };
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = await scryptAsync(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64'),
    derived.toString('base64'),
  ].join('$');
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (![N, r, p].every((v) => Number.isFinite(v) && v > 0)) return false;
  let salt;
  let expected;
  try {
    salt = Buffer.from(parts[4], 'base64');
    expected = Buffer.from(parts[5], 'base64');
  } catch {
    return false;
  }
  if (salt.length === 0 || expected.length === 0) return false;
  try {
    const actual = await scryptAsync(password, salt, expected.length, {
      N,
      r,
      p,
    });
    return (
      actual.length === expected.length &&
      crypto.timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}

/** Remaining lock in milliseconds (0 when the account is not locked). */
export function passwordLockRemaining(data) {
  const lockedUntil = data?.lockedUntil;
  const until = lockedUntil?.toMillis
    ? lockedUntil.toMillis()
    : Number(lockedUntil || 0);
  const remaining = until - Date.now();
  return remaining > 0 ? remaining : 0;
}

/** Next failure state: lock the account after PASSWORD_MAX_ATTEMPTS. */
export function nextPasswordFailureState(attempts) {
  if (attempts >= PASSWORD_MAX_ATTEMPTS) {
    return {
      failedAttempts: attempts,
      lockedUntil: new Date(Date.now() + PASSWORD_LOCK_MS),
    };
  }
  return { failedAttempts: attempts, lockedUntil: null };
}
