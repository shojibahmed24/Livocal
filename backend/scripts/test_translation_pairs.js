/**
 * Guards the "any two languages" promise for live translated calls.
 *
 * Azure covers the languages in AZURE_LANGUAGES; every other app language
 * must resolve through the Gemini fallback. This test reads the app's single
 * source of truth (call_language.dart), so adding a language to the picker
 * without a translation target fails CI.
 *
 * Run: node scripts/test_translation_pairs.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AZURE_LANGUAGES,
  azureLanguage,
  azurePairSupported,
  geminiLanguageCode,
  normaliseCode,
} from '../services/translation/languages.js';
import { activeProvider, geminiConfigured, providerForPair } from '../services/translation/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const appLanguagesFile = path.resolve(
  here,
  '../../lib/features/calls/models/call_language.dart'
);

const source = fs.readFileSync(appLanguagesFile, 'utf8');
const codes = [...source.matchAll(/code:\s*'([^']+)'/g)].map((m) => m[1]);
assert.ok(codes.length >= 70, `expected 70+ app languages, found ${codes.length}`);

// The app is the source of truth; every advertised language needs a target.
for (const code of codes) {
  const target = geminiLanguageCode(code);
  assert.match(
    target,
    /^[a-z]{2,4}$/,
    `Gemini target missing/invalid for app language "${code}"`
  );
}

// Regional variants must fold to the base language, not be sent verbatim.
assert.equal(geminiLanguageCode('bn-IN'), 'bn');
assert.equal(geminiLanguageCode('en-GB'), 'en');
assert.equal(geminiLanguageCode('es-MX'), 'es');
assert.equal(geminiLanguageCode('zh-TW'), 'zh');
assert.equal(geminiLanguageCode('pt-PT'), 'pt');
assert.equal(geminiLanguageCode('tl'), 'fil');
assert.equal(geminiLanguageCode('no'), 'nb');

// Every app language must resolve to at least one engine.
process.env.TRANSLATION_PROVIDER = 'azure';
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key';
assert.ok(geminiConfigured(), 'Gemini fallback must be available for this test');

const uncovered = [];
for (const code of codes) {
  if (azureLanguage(code)) continue;
  if (!providerForPair(code, code === 'en' ? 'bn' : 'en')) uncovered.push(code);
}
assert.deepEqual(uncovered, [], `languages with no translation engine: ${uncovered.join(', ')}`);

// A sample across scripts and families; each pair must be handled, either by
// Azure directly or by the Gemini fallback.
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

let azurePairs = 0;
let geminiPairs = 0;
for (const [from, to] of pairs) {
  const provider = providerForPair(from, to);
  assert.ok(provider, `${from} -> ${to} has no provider`);
  if (provider === 'azure') azurePairs++;
  else geminiPairs++;
  console.log(
    `${normaliseCode(from)} -> ${normaliseCode(to)}: ${provider}` +
      (azurePairSupported(from, to) ? ' (Azure)' : ' (Gemini fallback)')
  );
}

console.log(
  `\nOK: ${codes.length} app languages, ${Object.keys(AZURE_LANGUAGES).length} Azure languages, ` +
    `${azurePairs} sample pairs via Azure, ${geminiPairs} via Gemini fallback. ` +
    `Preferred provider: ${activeProvider()}.`
);
