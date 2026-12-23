import assert from 'node:assert/strict';
import {
  DEFAULT_LANG_A,
  DEFAULT_LANG_B,
  sanitizeLanguage,
} from '../services/translation/language_sanitize.js';
import { resolveLedgerProviderCost } from '../services/billing/provider_costs.js';

assert.equal(DEFAULT_LANG_A.code, 'bn');
assert.equal(DEFAULT_LANG_B.code, 'en');
assert.equal(sanitizeLanguage(null, DEFAULT_LANG_B), DEFAULT_LANG_B);
assert.equal(sanitizeLanguage('en', DEFAULT_LANG_A).code, 'en');
assert.deepEqual(sanitizeLanguage('bn-BD', DEFAULT_LANG_A), {
  code: 'bn-BD',
  englishName: 'bn-BD',
  nativeName: 'bn-BD',
  speechStyleHint: '',
});
assert.equal(sanitizeLanguage('not a code!', DEFAULT_LANG_B), DEFAULT_LANG_B);
const cleaned = sanitizeLanguage(
  {
    code: 'hi',
    englishName: 'Hindi',
    nativeName: 'हिन्दी',
    speechStyleHint: 'spoken Hindi',
  },
  DEFAULT_LANG_B
);
assert.deepEqual(cleaned, {
  code: 'hi',
  englishName: 'Hindi',
  nativeName: 'हिन्दी',
  speechStyleHint: 'spoken Hindi',
});
assert.equal(
  sanitizeLanguage(
    { code: 'en', englishName: 'bad<script>', nativeName: '<script>', speechStyleHint: '{x}' },
    DEFAULT_LANG_B
  ).englishName,
  DEFAULT_LANG_B.englishName
);
assert.equal(
  sanitizeLanguage({ code: 'bad!', englishName: 'Bad' }, DEFAULT_LANG_B).code,
  DEFAULT_LANG_B.code
);

assert.equal(resolveLedgerProviderCost({ providerCostUsd: 0.05 }), 0.05);
assert.equal(
  resolveLedgerProviderCost({ geminiCostUsd: 0.04, translationProvider: 'gemini' }),
  0.04
);
assert.equal(
  resolveLedgerProviderCost({ translationProvider: 'unknown', providerCostUsd: 'bad' }),
  0.035
);

console.log('language sanitize / ledger cost checks passed');
