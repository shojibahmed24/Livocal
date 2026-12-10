import crypto from 'node:crypto';

export const PASSWORD_RESETS_COLLECTION = 'password_resets';
export const PASSWORD_RESET_TTL_MS = 10 * 60 * 1000;

/**
 * Creates the one-time proof that allows a verified OTP/2FA session to replace
 * an existing password. The proof is stored server-side only; the client
 * receives the opaque token and must present it to `/api/auth/password/set`.
 */
export async function issuePasswordResetProof({
  firestore,
  uid,
  now = Date.now(),
  ttlMs = PASSWORD_RESET_TTL_MS,
  randomBytes = crypto.randomBytes,
}) {
  if (!firestore) throw new Error('firestore is required');
  if (!uid) throw new Error('uid is required');

  const token = randomBytes(32).toString('hex');
  await firestore.collection(PASSWORD_RESETS_COLLECTION).doc(token).set({
    uid,
    used: false,
    expiresAt: new Date(now + ttlMs),
    createdAt: new Date(now).toISOString(),
  });
  return token;
}
