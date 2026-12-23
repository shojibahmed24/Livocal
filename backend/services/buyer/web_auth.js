/** Buyer web portal availability, language preference, page auth and login page. */

export function createBuyerWebAuth({
  buyerPortalEnabled,
  getFirestore,
  resolveBuyer,
  countUnreadBuyerNotifications,
  buyerLang,
  setBuyerLangCookie,
  readBuyerCookie,
  BUYER_LANG_COOKIE,
  buyerCsrfToken,
  renderBuyerLogin,
  logger = console,
} = {}) {
  function buyerPortalAvailable(res) {
    if (!buyerPortalEnabled) {
      res.status(404).send('Not found');
      return false;
    }
    if (!getFirestore()) {
      res.status(503).send('unavailable');
      return false;
    }
    return true;
  }

  function resolveBuyerLanguage(req, res, profile = null) {
    const queryLang = String(req.query.lang || '').toLowerCase().slice(0, 2);
    if (queryLang && buyerLang(queryLang) === queryLang) {
      setBuyerLangCookie(req, res, queryLang);
      return queryLang;
    }
    if (profile?.language && buyerLang(profile.language) === profile.language) {
      return profile.language;
    }
    const cookieLang = String(
      readBuyerCookie(req, BUYER_LANG_COOKIE) || ''
    ).toLowerCase().slice(0, 2);
    if (cookieLang && buyerLang(cookieLang) === cookieLang) {
      return cookieLang;
    }
    const accept = String(req.headers['accept-language'] || '').toLowerCase();
    for (const part of accept.split(',')) {
      const code = part.split(';')[0].trim().slice(0, 2);
      if (code && buyerLang(code) === code) return code;
    }
    return 'en';
  }

  async function buyerPageProfile(req) {
    const resolved = await resolveBuyer(req, getFirestore());
    return resolved?.profile || null;
  }

  async function requireBuyerPage(req, res, next) {
    try {
      if (!buyerPortalAvailable(res)) return;
      const profile = await buyerPageProfile(req);
      if (!profile) {
        const nextUrl = encodeURIComponent(req.originalUrl || '/buyer');
        return res.redirect(`/buyer/login?next=${nextUrl}`);
      }
      req.buyerProfile = profile;
      req.buyerLang = resolveBuyerLanguage(req, res, profile);
      try {
        profile.unreadNotifications = await countUnreadBuyerNotifications(
          getFirestore(),
          profile.uid || profile.id
        );
      } catch (_) {
        profile.unreadNotifications = 0;
      }
      return next();
    } catch (err) {
      logger.error('[Buyer] page auth error:', err.message);
      return res.status(500).send('error');
    }
  }

  function sendBuyerLoginPage(req, res, options = {}) {
    const csrf = buyerCsrfToken(req, res);
    const lang = options.lang || resolveBuyerLanguage(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res
      .status(options.status || 200)
      .type('html')
      .send(
        renderBuyerLogin({
          csrf,
          step: options.step || 'phone',
          phone: options.phone || '',
          next: options.next || '',
          error: options.error || '',
          lang,
        })
      );
  }

  return {
    buyerPortalAvailable,
    resolveBuyerLanguage,
    buyerPageProfile,
    requireBuyerPage,
    sendBuyerLoginPage,
  };
}
