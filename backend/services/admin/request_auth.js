/** Admin web session lookup, CSRF enforcement and audit logging helpers. */

import {
  ADMIN_CSRF_COOKIE,
  ADMIN_SESSION_COOKIE,
  createCsrfToken,
  readCookie,
  setCsrfCookie,
  verifyAdminSession,
  verifyCsrf,
} from './session.js';

export function createAdminRequestAuth({ getFirestore } = {}) {
  function currentAdminSession(req) {
    return verifyAdminSession(readCookie(req, ADMIN_SESSION_COOKIE));
  }

  function logAdminAuthEvent(req, event, result) {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return;
    try {
      firestoreDb
        .collection('admin_audit')
        .add({
          event,
          result,
          method: req.method,
          path: String(req.originalUrl || req.url || '').split('?')[0],
          ip: req.ip || '',
          at: new Date().toISOString(),
          atMs: Date.now(),
          ua: String(req.headers['user-agent'] || '').slice(0, 180),
        })
        .catch(() => {});
    } catch (_) {}
  }

  function loginCsrf(req, res) {
    const token = readCookie(req, ADMIN_CSRF_COOKIE) || createCsrfToken();
    setCsrfCookie(req, res, token);
    return token;
  }

  function requireAdminCsrf(req, res) {
    if (
      req.method === 'GET' ||
      req.method === 'HEAD' ||
      req.method === 'OPTIONS'
    ) {
      return true;
    }
    const submitted = req.headers['x-csrf-token'] || req.body?.csrf;
    if (verifyCsrf(req, submitted)) return true;
    res.status(403).json({
      error: 'csrf_failed',
      message: 'CSRF token missing or invalid.',
    });
    return false;
  }

  return {
    currentAdminSession,
    logAdminAuthEvent,
    loginCsrf,
    requireAdminCsrf,
  };
}
