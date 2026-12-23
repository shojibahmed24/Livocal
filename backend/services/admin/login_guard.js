/**
 * Admin login failure tracking.
 * Five failed attempts from one IP in 15 minutes block further tries for
 * 15 minutes. Password and TOTP failures share the same counter.
 */

export const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const ADMIN_LOGIN_MAX_FAILURES = 5;

export function createAdminLoginGuard({
  getClientIp,
  windowMs = ADMIN_LOGIN_WINDOW_MS,
  maxFailures = ADMIN_LOGIN_MAX_FAILURES,
  now = Date.now,
} = {}) {
  const failures = new Map();

  function adminLoginKey(req) {
    return getClientIp(req);
  }

  function adminLoginBlocked(req) {
    const key = adminLoginKey(req);
    const entry = failures.get(key);
    if (!entry) return false;
    if (now() - entry.firstAt > windowMs) {
      failures.delete(key);
      return false;
    }
    return entry.count >= maxFailures;
  }

  function recordAdminLoginFailure(req) {
    const key = adminLoginKey(req);
    const current = now();
    const entry = failures.get(key);
    if (!entry || current - entry.firstAt > windowMs) {
      failures.set(key, { count: 1, firstAt: current });
    } else {
      entry.count += 1;
    }
  }

  function clearAdminLoginFailures(req) {
    failures.delete(adminLoginKey(req));
  }

  return {
    adminLoginBlocked,
    recordAdminLoginFailure,
    clearAdminLoginFailures,
  };
}
