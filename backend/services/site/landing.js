/** Landing page language selection and rendering helpers. */

export const LANDING_LANGS = ['bn', 'hi', 'ar', 'es', 'fr', 'de'];

export function createLandingHelpers({ publicOrigin, renderLanding } = {}) {
  function renderLandingFor(req, lang, nonce = '') {
    return renderLanding({ lang, origin: publicOrigin(req), nonce });
  }

  /** Best language for this request: ?lang=, then Accept-Language, then English. */
  function pickLandingLang(req) {
    const explicit = String(req.query.lang || '').toLowerCase().slice(0, 2);
    if (explicit === 'en' || LANDING_LANGS.includes(explicit)) return explicit;
    const accept = String(req.headers['accept-language'] || '').toLowerCase();
    const preferred = accept
      .split(',')
      .map((part) => part.split(';')[0].trim().slice(0, 2));
    for (const code of preferred) {
      if (code === 'en' || LANDING_LANGS.includes(code)) return code;
    }
    return 'en';
  }

  return { renderLandingFor, pickLandingLang };
}
