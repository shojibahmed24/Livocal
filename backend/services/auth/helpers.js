/** Firebase auth middleware, account re-auth and password helper service. */

import crypto from 'crypto';

export const AUTH_PASSWORDS = 'auth_passwords';

export function createAuthHelpers({
  getFirestore,
  getAuthService,
  getAppCheck,
  verifyAuthFreshness,
  verifyAccountReauth,
  verifyPassword,
  verifySecondFactor,
  isTwoFactorEnabled,
  fieldTimestamp,
  twoFactorChallenges,
  now = () => Date.now(),
  logger = console,
} = {}) {
  async function verifyAppCheckToken(rawToken) {
    if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) {
      return { ok: false, reason: 'missing' };
    }
    try {
      await getAppCheck().verifyToken(rawToken.trim());
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  }

  async function authenticateRequest(req, res, next) {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error:
          'Missing or malformed Authorization header. Bearer Firebase ID token is required.',
      });
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return res.status(401).json({ error: 'Empty Bearer token provided.' });
    }

    const authService = getAuthService();
    if (!authService) {
      logger.error(
        '[Auth] Cannot verify ID token: Firebase Auth service is not initialized.'
      );
      return res.status(503).json({
        error: 'Firebase Auth service is unavailable on the server.',
      });
    }

    try {
      const decoded = await authService.verifyIdToken(token);
      req.user = decoded;
      return next();
    } catch (err) {
      logger.warn('[Auth] Firebase ID Token invalid or expired:', err.message);
      return res.status(401).json({
        error: 'Unauthorized: Invalid or expired Firebase ID token.',
      });
    }
  }

  function passwordDoc(uid) {
    return getFirestore().collection(AUTH_PASSWORDS).doc(uid);
  }

  /**
   * High-risk account actions must prove possession of a password or TOTP code,
   * not just a Firebase session. Legacy OTP-only accounts are tagged and allowed.
   */
  function requireFreshAuth(req, res, next) {
    const freshness = verifyAuthFreshness(req.user);
    if (!freshness.ok) {
      return res
        .status(freshness.status || 401)
        .json({ error: freshness.error || 'REAUTH_REQUIRED' });
    }
    return next();
  }

  async function requireAccountReauth(uid, body) {
    const snap = await passwordDoc(uid).get();
    const passwordData = snap.exists ? snap.data() : null;
    return verifyAccountReauth({
      uid,
      passwordData,
      twoFactorEnabled: await isTwoFactorEnabled(uid),
      currentPassword: body?.currentPassword,
      totpCode: body?.totpCode,
      verifyPasswordFn: verifyPassword,
      verifySecondFactorFn: verifySecondFactor,
    });
  }

  async function hasPassword(uid) {
    if (!getFirestore() || !uid) return false;
    try {
      const snap = await passwordDoc(uid).get();
      return Boolean(snap.data()?.passwordHash);
    } catch {
      return false;
    }
  }

  async function findAuthUserByPhone(phone) {
    const authService = getAuthService();
    try {
      return await authService.getUserByPhoneNumber(phone);
    } catch (err) {
      if (
        err.code !== 'auth/user-not-found' &&
        err.code !== 'auth/operation-not-allowed'
      ) {
        throw err;
      }
    }
    const fallbackUid = `phone_${phone.replace(/\D/g, '')}`;
    try {
      return await authService.getUser(fallbackUid);
    } catch (err) {
      if (err.code === 'auth/user-not-found') return null;
      throw err;
    }
  }

  async function createPasswordChallenge(uid) {
    const challengeId = crypto.randomUUID();
    await getFirestore()
      .collection(twoFactorChallenges)
      .doc(challengeId)
      .set({
        uid,
        used: false,
        expiresAt: fieldTimestamp.fromMillis(now() + 5 * 60 * 1000),
        createdAt: new Date(now()).toISOString(),
      });
    return challengeId;
  }

  function sendOtpError(res, err) {
    const status = Number(err?.status) || 500;
    const body = {
      error: err?.code || 'OTP_ERROR',
      message:
        status >= 500
          ? 'OTP service is temporarily unavailable.'
          : err?.message || 'OTP request failed.',
    };
    if (err?.retryAfter) body.retryAfter = err.retryAfter;
    if (status >= 500) {
      logger.error(
        '[OTP] request failed:',
        err?.code || 'UNKNOWN',
        err?.message
      );
    }
    return res.status(status).json(body);
  }

  return {
    verifyAppCheckToken,
    authenticateRequest,
    passwordDoc,
    requireFreshAuth,
    requireAccountReauth,
    hasPassword,
    findAuthUserByPhone,
    createPasswordChallenge,
    sendOtpError,
  };
}
