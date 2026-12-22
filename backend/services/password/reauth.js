/**
 * High-risk account actions require a recently issued ID token (`auth_time`),
 * not just any still-valid session token from an old device.
 */
export function verifyAuthFreshness(
  decoded,
  { maxAgeMs = 15 * 60 * 1000, now = Date.now() } = {}
) {
  const authTime = Number(decoded?.auth_time);
  if (!Number.isFinite(authTime) || authTime <= 0) {
    return { ok: false, status: 401, error: 'REAUTH_REQUIRED' };
  }
  if (now - authTime * 1000 > maxAgeMs) {
    return { ok: false, status: 401, error: 'REAUTH_REQUIRED' };
  }
  if (authTime * 1000 - now > 60 * 1000) {
    return { ok: false, status: 401, error: 'REAUTH_REQUIRED' };
  }
  return { ok: true };
}

/**
 * Re-authentication for high-risk account actions (change number, delete).
 * A password is preferred; a TOTP code is an acceptable second factor. Legacy
 * accounts with neither a password nor 2FA are allowed through and tagged
 * `legacy` so they can be migrated later.
 */
export async function verifyAccountReauth({
  uid,
  passwordData,
  twoFactorEnabled = false,
  currentPassword = '',
  totpCode = '',
  verifyPasswordFn,
  verifySecondFactorFn,
}) {
  const hash = passwordData?.passwordHash || null;
  const password = String(currentPassword || '');
  const code = String(totpCode || '').trim();

  if (hash && password) {
    const ok = await verifyPasswordFn(password, hash);
    if (ok) return { ok: true, method: 'password' };
  }

  if (twoFactorEnabled && code) {
    const ok = await verifySecondFactorFn(uid, code);
    if (ok) return { ok: true, method: 'totp' };
  }

  if (hash || twoFactorEnabled) {
    return {
      ok: false,
      status: 401,
      error: twoFactorEnabled && !hash ? 'REAUTH_REQUIRED' : 'INVALID_REAUTH',
    };
  }

  // No password and no TOTP: force a password setup via the OTP reset flow
  // before allowing a phone-number migration or account deletion.
  return { ok: false, status: 403, error: 'SET_PASSWORD_REQUIRED' };
}
