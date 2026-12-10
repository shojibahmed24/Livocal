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

  return { ok: true, method: 'legacy', legacy: true };
}
