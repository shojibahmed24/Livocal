/** Admin login/security page rendering and /admin UI authentication gate. */

export function createAdminUiAuth({
  getAdminSecret = () => process.env.ADMIN_SECRET,
  totpEnabled,
  totpSecret,
  totpIssuer,
  totpAccount,
  currentAdminSession,
  loginCsrf,
  adminLoginBlocked,
  clearAdminLoginFailures,
  recordAdminLoginFailure,
  setAdminSessionCookie,
  createAdminSession,
  safeCompareSecrets,
  buildOtpAuthUri,
  QRCode,
  recoveryStatus,
  getFirestore,
  renderAdminLogin,
  renderAdminSecurity,
  logger = console,
} = {}) {
  function sendAdminLoginPage(req, res, { status = 200, error = '' } = {}) {
    const csrfToken = loginCsrf(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res
      .status(status)
      .type('html')
      .send(
        renderAdminLogin({
          csrfToken,
          totpEnabled,
          error,
        })
      );
  }

  async function sendAdminSecurityPage(
    req,
    res,
    { newCodes = null, message = '', status = 200 } = {}
  ) {
    const session = currentAdminSession(req);
    if (!session) return res.redirect('/admin/login');
    let qrDataUrl = '';
    let otpauthUri = '';
    if (totpEnabled) {
      otpauthUri = buildOtpAuthUri({
        secret: totpSecret,
        issuer: totpIssuer,
        account: totpAccount,
      });
      try {
        qrDataUrl = await QRCode.toDataURL(otpauthUri, {
          margin: 1,
          width: 420,
          color: { dark: '#04070d', light: '#ffffff' },
        });
      } catch (err) {
        logger.warn('[AdminSecurity] QR generation failed:', err.message);
      }
    }
    const csrfToken = loginCsrf(req, res);
    const recovery = await recoveryStatus(getFirestore());
    res.setHeader('Cache-Control', 'no-store');
    return res
      .status(status)
      .type('html')
      .send(
        renderAdminSecurity({
          csrfToken,
          totpEnabled,
          qrDataUrl,
          otpauthUri,
          recovery,
          newCodes,
          message,
        })
      );
  }

  function adminUiAuth(req, res, next) {
    const secret = getAdminSecret();
    if (!secret) return res.status(404).end();

    if (currentAdminSession(req)) {
      const path = String(req.originalUrl || '').split('?')[0];
      if (
        req.method === 'GET' &&
        (path === '/admin' ||
          path === '/admin/' ||
          path === '/admin/index.html')
      ) {
        loginCsrf(req, res);
      }
      return next();
    }

    const accept = String(req.headers.accept || '');
    if (adminLoginBlocked(req)) {
      if (accept.includes('text/html')) {
        return res.redirect(303, '/admin/login');
      }
      return res.status(429).json({ error: 'too_many_attempts' });
    }

    // Legacy password-only mode: Basic auth is still accepted while TOTP is
    // not configured. Once TOTP is enabled, only the login page can create a
    // session.
    if (!totpEnabled) {
      const header = req.headers.authorization || '';
      if (header.startsWith('Basic ')) {
        const decoded = Buffer.from(header.slice(6), 'base64').toString(
          'utf8'
        );
        const separator = decoded.indexOf(':');
        const password =
          separator >= 0 ? decoded.slice(separator + 1) : decoded;
        if (safeCompareSecrets(password, secret)) {
          clearAdminLoginFailures(req);
          setAdminSessionCookie(req, res, createAdminSession('admin'));
          return next();
        }
        recordAdminLoginFailure(req);
      }
    }

    if (accept.includes('text/html')) {
      return res.redirect('/admin/login');
    }
    return res.status(401).json({ error: 'admin_auth_required' });
  }

  return {
    sendAdminLoginPage,
    sendAdminSecurityPage,
    adminUiAuth,
  };
}
