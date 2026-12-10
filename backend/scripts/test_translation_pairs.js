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

// Every advertised language must resolve to a Gemini target.
for (const code of codes) {
  const target = geminiLanguageCode(code);
  assert.match(
    target,
    /^[a-z]{2,4}$/,
    `Gemini target missing/invalid for app language "${code}"`
  );
}

// ISO aliases used by the app registry must keep resolving.
assert.equal(geminiLanguageCode('bn-IN'), 'bn');
assert.equal(geminiLanguageCode('en-GB'), 'en');
assert.equal(geminiLanguageCode('es-MX'), 'es');
assert.equal(geminiLanguageCode('tl'), 'fil');
assert.equal(geminiLanguageCode('no'), 'nb');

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
  ['ha', 'yo'],
  ['tl', 'vi'],
  ['my', 'km'],
  ['af', 'zu'],
];

for (const [from, to] of pairs) {
  assert.equal(
    providerForPair(from, to),
    'gemini',
    `${from} -> ${to} must use Gemini`
  );
}

// Any app language <-> English must resolve to Gemini in both directions.
for (const code of codes) {
  if (normaliseCode(code) === 'en') continue;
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

console.log(
  `OK: ${codes.length} app languages, all Gemini-first; ` +
    `${pairs.length} sample pairs verified.`
);
