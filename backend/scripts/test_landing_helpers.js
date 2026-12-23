import assert from 'node:assert/strict';
import {
  LANDING_LANGS,
  createLandingHelpers,
} from '../services/site/landing.js';

assert.deepEqual(LANDING_LANGS, ['bn', 'hi', 'ar', 'es', 'fr', 'de']);
const rendered = [];
const { renderLandingFor, pickLandingLang } = createLandingHelpers({
  publicOrigin: (req) => `https://${req.originHost || 'livocal.app'}`,
  renderLanding: (options) => {
    rendered.push(options);
    return `page:${options.lang}:${options.nonce}`;
  },
});

assert.equal(
  renderLandingFor({ originHost: 'evil.example' }, 'bn', 'n1'),
  'page:bn:n1'
);
assert.deepEqual(rendered[0], {
  lang: 'bn',
  origin: 'https://evil.example',
  nonce: 'n1',
});

assert.equal(pickLandingLang({ query: { lang: 'bn' }, headers: {} }), 'bn');
assert.equal(pickLandingLang({ query: { lang: 'EN' }, headers: {} }), 'en');
assert.equal(
  pickLandingLang({ query: { lang: 'xx' }, headers: { 'accept-language': 'fr-FR, de' } }),
  'fr'
);
assert.equal(
  pickLandingLang({ query: {}, headers: { 'accept-language': 'ja-JP' } }),
  'en'
);
assert.equal(pickLandingLang({ query: {}, headers: {} }), 'en');

console.log('landing helper checks passed');
