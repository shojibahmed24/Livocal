/**
 * Guards the Gemini-first translation contract for live calls.
 *
 * Gemini 4 Live Translate is the product engine for every advertised app
 * language. Azure is dormant and opt-in only: a stale TRANSLATION_PROVIDER
 * value left on a deployed service must never switch calls back to Microsoft.
 *
 * Run: node scripts/test_translation_pairs.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GEMINI_TRANSLATE_LANGUAGES,
  geminiLanguageCode,
  normaliseCode,
} from '../services/translation/languages.js';
import {
  activeProvider,
  geminiConfigured,
  providerForPair,
} from '../services/translation/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const appLanguagesFile = path.resolve(
  here,
  '../../lib/features/calls/models/call_language.dart'
);

const source = fs.readFileSync(appLanguagesFile, 'utf8');
const codes = [...source.matchAll(/code:\s*'([^']+)'/g)].map((m) => m[1]);
assert.ok(codes.length >= 70, `expected 70+ app languages, found ${codes.length}`);

// Gemini 4 Live Translate's official target list has 78 languages / 79 codes.
assert.ok(
  GEMINI_TRANSLATE_LANGUAGES.size >= 78,
  `expected 78+ Gemini target codes, found ${GEMINI_TRANSLATE_LANGUAGES.size}`
);

// App languages Gemini does not offer as a translation target yet. They stay
// available for direct voice calls, but must never claim Gemini support.
const DIRECT_VOICE_ONLY = new Set(['as', 'or', 'ps', 'yo']);

// Every advertised language either resolves to a supported Gemini target or
// is explicitly direct-voice only.
for (const code of codes) {
  const target = geminiLanguageCode(code);
  if (DIRECT_VOICE_ONLY.has(code)) {
    assert.equal(
      target,
      '',
      `${code} must not claim Gemini translation support`
    );
    continue;
  }
  assert.ok(
    GEMINI_TRANSLATE_LANGUAGES.has(target),
    `no supported Gemini target for app language "${code}" (got "${target}")`
  );
}

// The product promise is 70+ translated languages, not just 70+ picker rows.
const translatedCodes = codes.filter((code) => geminiLanguageCode(code));
assert.ok(
  translatedCodes.length >= 70,
  `expected 70+ translated app languages, found ${translatedCodes.length}`
);

// ISO aliases and script variants must resolve to the documented codes.
assert.equal(geminiLanguageCode('bn-IN'), 'bn');
assert.equal(geminiLanguageCode('en-GB'), 'en');
assert.equal(geminiLanguageCode('es-MX'), 'es');
assert.equal(geminiLanguageCode('zh'), 'zh-Hans');
assert.equal(geminiLanguageCode('zh-TW'), 'zh-Hant');
assert.equal(geminiLanguageCode('pt'), 'pt-BR');
assert.equal(geminiLanguageCode('pt-PT'), 'pt-PT');
assert.equal(geminiLanguageCode('tl'), 'fil');
assert.equal(geminiLanguageCode('no'), 'no');

// Product default: Gemini, even when no provider env is set at all.
delete process.env.TRANSLATION_PROVIDER;
delete process.env.AZURE_TRANSLATION_ENABLED;
assert.equal(activeProvider(), 'gemini', 'default provider must be Gemini');

// Regression: an old dashboard value alone must not bring Azure back.
process.env.TRANSLATION_PROVIDER = 'azure';
assert.equal(
  activeProvider(),
  'gemini',
  'Azure must require AZURE_TRANSLATION_ENABLED=true'
);

// With the key present every app language translates through Gemini.
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key';
assert.ok(geminiConfigured(), 'Gemini must be configured for this test');

const pairs = [
  ['bn', 'en'],
  ['bn', 'hi'],
  ['hi', 'ar'],
  ['ar', 'tr'],
  ['es', 'fr'],
  ['de', 'ja'],
  ['zh', 'ko'],
  ['pt', 'ru'],
  ['sw', 'am'],
  ['ur', 'fa'],
  ['ha', 'rw'],
  ['tl', 'vi'],
  ['my', 'km'],
  ['af', 'zu'],
  ['zh', 'en'],
  ['pt', 'es'],
  ['jv', 'su'],
  ['sd', 'en'],
];

for (const [from, to] of pairs) {
  assert.equal(
    providerForPair(from, to),
    'gemini',
    `${from} -> ${to} must use Gemini`
  );
}

// Any supported app language <-> English must resolve to Gemini in both directions.
for (const code of codes) {
  if (normaliseCode(code) === 'en') continue;
  if (DIRECT_VOICE_ONLY.has(code)) continue;
  assert.equal(
    providerForPair(code, 'en'),
    'gemini',
    `${code} -> en must use Gemini`
  );
  assert.equal(
    providerForPair('en', code),
    'gemini',
    `en -> ${code} must use Gemini`
  );
}

// Unsupported targets must fall back to direct voice instead of a failed setup.
assert.equal(providerForPair('as', 'en'), null);
assert.equal(providerForPair('en', 'yo'), null);

console.log(
  `OK: ${codes.length} app languages, ${translatedCodes.length} Gemini targets, ` +
    `${DIRECT_VOICE_ONLY.size} direct-voice only; ${pairs.length} sample pairs verified.`
);
