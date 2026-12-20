/**
 * Guards provider error-code normalization so app-facing errors only expose
 * generic translation error codes.
 *
 * Run: node scripts/test_provider_error_mapping.js
 */
import assert from 'node:assert/strict';

import { normalizeProviderErrorCode } from '../services/translation/errors.js';

const mappings = [
  ['TRANSLATION_CAPACITY', 'TRANSLATION_CAPACITY'],
  ['LANG_UNSUPPORTED', 'LANG_UNSUPPORTED'],
  ['GEMINI_LANG_UNSUPPORTED', 'LANG_UNSUPPORTED'],
  ['PALABRA_LANG_UNSUPPORTED', 'LANG_UNSUPPORTED'],
  ['SONIOX_LANG_UNSUPPORTED', 'LANG_UNSUPPORTED'],
  ['SONIOX_SAME_LANGUAGE_DIRECT', 'LANG_UNSUPPORTED'],
  ['TRANSLATION_UNAVAILABLE', 'TRANSLATION_UNAVAILABLE'],
  ['GEMINI_NOT_CONFIGURED', 'TRANSLATION_UNAVAILABLE'],
  ['PALABRA_NOT_CONFIGURED', 'TRANSLATION_UNAVAILABLE'],
  ['SONIOX_NOT_CONFIGURED', 'TRANSLATION_UNAVAILABLE'],
  ['GEMINI_MISSING_API_KEY', 'TRANSLATION_UNAVAILABLE'],
  ['MISSING_API_KEY', 'TRANSLATION_UNAVAILABLE'],
  ['TRANSLATION_PROVIDER_ERROR', 'TRANSLATION_PROVIDER_ERROR'],
  ['GEMINI_UPSTREAM_ERROR', 'TRANSLATION_PROVIDER_ERROR'],
  ['PALABRA_CANCELED', 'TRANSLATION_PROVIDER_ERROR'],
  ['SONIOX_START_TIMEOUT', 'TRANSLATION_PROVIDER_ERROR'],
  ['UNKNOWN_CODE', 'TRANSLATION_PROVIDER_ERROR'],
  ['', 'TRANSLATION_PROVIDER_ERROR'],
  [null, 'TRANSLATION_PROVIDER_ERROR'],
  [undefined, 'TRANSLATION_PROVIDER_ERROR'],
];

for (const [input, expected] of mappings) {
  assert.equal(
    normalizeProviderErrorCode(input),
    expected,
    `${String(input)} must map to ${expected}`
  );
}

assert.equal(
  normalizeProviderErrorCode('  SONIOX_NOT_CONFIGURED  '),
  'TRANSLATION_UNAVAILABLE'
);
assert.equal(
  normalizeProviderErrorCode('SONIOX_LANG_UNSUPPORTED', 'OTHER'),
  'LANG_UNSUPPORTED'
);
assert.equal(normalizeProviderErrorCode(' CUSTOM_CODE ', 'FALLBACK'), 'FALLBACK');
assert.equal(normalizeProviderErrorCode(123, 'FALLBACK'), 'FALLBACK');

console.log('OK: provider error codes normalized to app-safe generic codes.');
