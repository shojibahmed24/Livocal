/**
 * Guards the Soniox language map and the backend same-language family helper.
 *
 * Run: node scripts/test_soniox_languages.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  APP_LANGUAGE_CODES,
  isSameLanguageFamily,
  normaliseLanguageFamilyBase,
} from '../services/translation/app_languages.js';
import {
  SONIOX_LANGUAGES,
  SONIOX_SUPPORTED_CODES,
  sonioxLanguage,
} from '../services/translation/providers/soniox_languages.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const appLanguagesFile = path.resolve(
  here,
  '../../lib/features/calls/models/call_language.dart'
);

// --- App language list parity with the Flutter registry ---
const dartSource = fs.readFileSync(appLanguagesFile, 'utf8');
const dartCodes = [...dartSource.matchAll(/code:\s*'([^']+)'/g)].map((m) => m[1]);
assert.equal(dartCodes.length, 76, `expected 76 app languages, found ${dartCodes.length}`);
assert.equal(new Set(dartCodes).size, 76, 'app language codes must be unique');

// --- Soniox language map ---
const SONIOX_ISO_CODES = new Set([
  'af', 'sq', 'ar', 'az', 'eu', 'be', 'bn', 'bs', 'bg', 'ca', 'zh', 'hr',
  'cs', 'da', 'nl', 'en', 'et', 'fi', 'fr', 'gl', 'de', 'el', 'gu', 'he',
  'hi', 'hu', 'is', 'id', 'it', 'ja', 'kn', 'kk', 'ko', 'lv', 'lt', 'mk',
  'ms', 'ml', 'mr', 'no', 'fa', 'pl', 'pt', 'ro', 'ru', 'sr', 'sk', 'sl',
  'es', 'su', 'sw', 'sv', 'tl', 'ta', 'te', 'th', 'tr', 'uk', 'ur', 'uz',
  'vi', 'cy',
]);

const sonioxKeys = Object.keys(SONIOX_LANGUAGES);
assert.equal(sonioxKeys.length, 58, `expected 58 Soniox languages, found ${sonioxKeys.length}`);
assert.equal(new Set(sonioxKeys).size, 58, 'Soniox language keys must be unique');
assert.deepEqual(SONIOX_SUPPORTED_CODES, sonioxKeys);
assert.deepEqual(
  SONIOX_SUPPORTED_CODES,
  APP_LANGUAGE_CODES.filter((code) =>
    Object.prototype.hasOwnProperty.call(SONIOX_LANGUAGES, code)
  ),
  'Soniox supported codes must follow APP_LANGUAGE_CODES order'
);

const appCodeSet = new Set(APP_LANGUAGE_CODES);
const dartCodeSet = new Set(dartCodes);
for (const code of sonioxKeys) {
  assert.ok(appCodeSet.has(code), `Soniox code "${code}" is not an app language`);
  assert.ok(dartCodeSet.has(code), `Soniox code "${code}" is not in the Flutter registry`);
  const iso = SONIOX_LANGUAGES[code];
  assert.ok(
    SONIOX_ISO_CODES.has(iso),
    `Soniox ISO code "${iso}" for "${code}" is not in the allowed list`
  );
  const expected = code.split('-')[0].toLowerCase();
  assert.equal(iso, expected, `${code} must map to ${expected}`);
}

assert.equal(SONIOX_SUPPORTED_CODES[0], 'bn');
assert.equal(SONIOX_SUPPORTED_CODES[SONIOX_SUPPORTED_CODES.length - 1], 'su');
for (const code of [
  'bn', 'bn-IN', 'en-GB', 'gu', 'kn', 'ml', 'mr', 'ta', 'te', 'zh', 'af', 'su',
]) {
  assert.ok(
    SONIOX_SUPPORTED_CODES.includes(code),
    `${code} must be supported by Soniox`
  );
}

// Deliberately excluded app languages.
for (const code of [
  'zh-TW', 'pa', 'ne', 'si', 'as', 'or', 'my', 'km', 'lo', 'mn', 'ps',
  'am', 'ha', 'yo', 'zu', 'jv', 'sd', 'rw',
]) {
  assert.equal(
    Object.prototype.hasOwnProperty.call(SONIOX_LANGUAGES, code),
    false,
    `${code} must be excluded from SONIOX_LANGUAGES`
  );
}

// --- sonioxLanguage ---
assert.equal(SONIOX_LANGUAGES['bn-IN'], 'bn');
assert.equal(SONIOX_LANGUAGES['en-GB'], 'en');
assert.equal(SONIOX_LANGUAGES['es-MX'], 'es');
assert.equal(SONIOX_LANGUAGES['pt-PT'], 'pt');
assert.equal(SONIOX_LANGUAGES.zh, 'zh');
assert.equal(SONIOX_LANGUAGES.tl, 'tl');
assert.equal(SONIOX_LANGUAGES.no, 'no');
assert.equal(SONIOX_LANGUAGES.he, 'he');
assert.equal(SONIOX_LANGUAGES.hi, 'hi');

assert.equal(sonioxLanguage('bn'), 'bn');
assert.equal(sonioxLanguage('bn-IN'), 'bn');
assert.equal(sonioxLanguage('en-GB'), 'en');
assert.equal(sonioxLanguage('es-MX'), 'es');
assert.equal(sonioxLanguage('pt-PT'), 'pt');
assert.equal(sonioxLanguage('zh'), 'zh');
assert.equal(sonioxLanguage('tl'), 'tl');
assert.equal(sonioxLanguage('no'), 'no');
assert.equal(sonioxLanguage('he'), 'he');
assert.equal(sonioxLanguage('hi'), 'hi');
assert.equal(sonioxLanguage(' bn '), 'bn');

assert.equal(sonioxLanguage('zh-TW'), '');
assert.equal(sonioxLanguage('pa'), '');
assert.equal(sonioxLanguage('ne'), '');
assert.equal(sonioxLanguage('sd'), '');
assert.equal(sonioxLanguage('rw'), '');
assert.equal(sonioxLanguage('as'), '');
assert.equal(sonioxLanguage('my'), '');
assert.equal(sonioxLanguage(''), '');
assert.equal(sonioxLanguage('toString'), '');
assert.equal(sonioxLanguage('constructor'), '');
assert.equal(sonioxLanguage(null), '');
assert.equal(sonioxLanguage(undefined), '');

// --- isSameLanguageFamily ---
for (const [a, b] of [
  ['bn', 'bn-IN'],
  ['en', 'en-GB'],
  ['es', 'es-MX'],
  ['pt', 'pt-PT'],
  ['zh', 'zh-TW'],
  ['zh-Hans', 'zh-Hant'],
  ['zh_CN', 'zh_TW'],
  ['tl', 'fil'],
  ['tl', 'fil-PH'],
  ['no', 'nb'],
  ['he', 'iw'],
  ['id', 'in'],
  ['jv', 'jw'],
  ['ro', 'mo'],
  ['BN', 'bn-in'],
  [' bn ', 'bn-IN'],
]) {
  assert.equal(
    isSameLanguageFamily(a, b),
    true,
    `${a} and ${b} must be the same language family`
  );
}

for (const [a, b] of [
  ['bn', 'en'],
  ['hi', 'ur'],
  ['', ''],
  ['', 'bn'],
  ['bn', ''],
  ['   ', 'bn'],
  [null, 'bn'],
  [undefined, 'bn'],
  ['bn', undefined],
]) {
  assert.equal(
    isSameLanguageFamily(a, b),
    false,
    `${a} and ${b} must not be the same language family`
  );
}
assert.equal(isSameLanguageFamily(undefined, 'bn'), false);

// --- normaliseLanguageFamilyBase ---
assert.equal(normaliseLanguageFamilyBase(' bn-IN '), 'bn');
assert.equal(normaliseLanguageFamilyBase('zh_CN'), 'zh');
assert.equal(normaliseLanguageFamilyBase('fil-PH'), 'tl');
assert.equal(normaliseLanguageFamilyBase('nb'), 'no');
assert.equal(normaliseLanguageFamilyBase('iw'), 'he');
assert.equal(normaliseLanguageFamilyBase('in'), 'id');
assert.equal(normaliseLanguageFamilyBase('jw'), 'jv');
assert.equal(normaliseLanguageFamilyBase('mo'), 'ro');
assert.equal(normaliseLanguageFamilyBase('mo-RO'), 'ro');
assert.equal(normaliseLanguageFamilyBase(''), '');
assert.equal(normaliseLanguageFamilyBase('   '), '');
assert.equal(normaliseLanguageFamilyBase(null), '');
assert.equal(normaliseLanguageFamilyBase(undefined), '');

console.log(
  `OK: ${SONIOX_SUPPORTED_CODES.length} Soniox languages, same-language family helper verified.`
);
