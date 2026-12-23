/** Account 2FA security document, TOTP/recovery verification helpers. */

import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';

export const TWO_FACTOR_COLLECTION = 'account_security';
export const TWO_FACTOR_CHALLENGES = 'twofa_challenges';

export function createTwoFactorService({
  getFirestore,
  verifyTotpCode,
  fieldValue = FieldValue,
  logger = console,
} = {}) {
  function twoFactorDoc(uid) {
    return getFirestore().collection(TWO_FACTOR_COLLECTION).doc(uid);
  }

  function recoveryCodeHash(uid, code) {
    return crypto
      .createHash('sha256')
      .update(`${uid}:${String(code || '').trim().toUpperCase()}`)
      .digest('hex');
  }

  async function isTwoFactorEnabled(uid) {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return false;
    const snap = await twoFactorDoc(uid).get();
    return Boolean(snap.exists && snap.data()?.enabled === true);
  }

  async function verifySecondFactor(uid, code) {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return false;
    const snap = await twoFactorDoc(uid).get();
    if (!snap.exists) {
      logger.warn('[2FA] verify failed: no security document for', uid);
      return false;
    }
    const data = snap.data() || {};
    if (data.enabled !== true) {
      logger.warn('[2FA] verify failed: 2FA not enabled for', uid);
      return false;
    }
    const totpOk = verifyTotpCode(data.secret, code, { window: 2 });
    if (totpOk) return true;
    const hash = recoveryCodeHash(uid, code);
    const hashes = Array.isArray(data.recoveryHashes)
      ? data.recoveryHashes
      : [];
    if (!hashes.includes(hash)) {
      logger.warn(
        '[2FA] verify failed: invalid TOTP/recovery code for',
        uid,
        `codeLength=${String(code || '').trim().length}`,
        `hasSecret=${Boolean(data.secret)}`,
        `recoveryCodes=${hashes.length}`
      );
      return false;
    }
    await twoFactorDoc(uid).update({
      recoveryHashes: fieldValue.arrayRemove(hash),
    });
    return true;
  }

  return {
    twoFactorDoc,
    recoveryCodeHash,
    isTwoFactorEnabled,
    verifySecondFactor,
  };
}
