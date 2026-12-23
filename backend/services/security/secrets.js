import crypto from 'node:crypto';

export function safeEqualSecret(provided, expected) {
  const a = Buffer.from(String(provided || ''));
  const b = Buffer.from(String(expected || ''));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

export const safeCompareSecrets = (provided, target) => {
  if (typeof provided !== 'string' || typeof target !== 'string') return false;
  const providedBuf = Buffer.from(provided, 'utf8');
  const targetBuf = Buffer.from(target, 'utf8');
  if (providedBuf.length !== targetBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, targetBuf);
};
