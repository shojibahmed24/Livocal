/**
 * Guards the pure translation provider registry helpers and language maps.
 *
 * Run: node scripts/test_translation_registry.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { APP_LANGUAGE_CODES } from '../services/translation/app_languages.js';
import {
  PALABRA_LANGUAGES,
  palabraLanguage,
} from '../services/translation/providers/palabra_languages.js';
import {
  describeProvider,
  pickActiveProvider,
  providerCapabilities,
  providerForPair,
  validateProviderSelection,
} from '../services/translation/registry.js';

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
assert.equal(APP_LANGUAGE_CODES.length, 76);
assert.equal(new Set(APP_LANGUAGE_CODES).size, 76);
assert.deepEqual(APP_LANGUAGE_CODES, dartCodes);

// --- Palabra language map ---
const palabraCodes = Object.keys(PALABRA_LANGUAGES);
assert.equal(palabraCodes.length, 47);
const appCodeSet = new Set(APP_LANGUAGE_CODES);
for (const code of palabraCodes) {
  assert.ok(appCodeSet.has(code), `Palabra code "${code}" is not an app language`);
  const mapping = PALABRA_LANGUAGES[code];
  assert.equal(typeof mapping.source, 'string');
  assert.equal(typeof mapping.target, 'string');
  assert.ok(mapping.source.length > 0);
  assert.ok(mapping.target.length > 0);
}
assert.equal(palabraLanguage('bn'), null);
assert.equal(palabraLanguage('bn-IN'), null);
assert.deepEqual(palabraLanguage('pt-PT'), { source: 'pt', target: 'pt-eu' });
assert.deepEqual(palabraLanguage('tl'), { source: 'fil', target: 'fil' });
assert.deepEqual(palabraLanguage('zh'), { source: 'zh', target: 'zh-hans' });
assert.deepEqual(palabraLanguage('zh-TW'), { source: 'zh', target: 'zh-hant' });
assert.deepEqual(palabraLanguage('en-GB'), { source: 'en', target: 'en-gb' });
assert.deepEqual(palabraLanguage('es'), { source: 'es', target: 'es' });

// palabraLanguage returns a fresh copy so callers cannot mutate the shared map.
{
  const mutable = palabraLanguage('pt-PT');
  mutable.target = 'hacked';
  mutable.source = 'hacked';
  assert.deepEqual(PALABRA_LANGUAGES['pt-PT'], { source: 'pt', target: 'pt-eu' });
  assert.deepEqual(palabraLanguage('pt-PT'), { source: 'pt', target: 'pt-eu' });
}

// --- Fake provider descriptors ---
const DIRECT_VOICE_ONLY = new Set(['as', 'or', 'ps', 'yo']);

const geminiFake = {
  id: 'gemini',
  displayName: 'Gemini Live Translate',
  requiredEnv: ['GEMINI_API_KEY'],
  isConfigured: (env = process.env) => Boolean(env?.GEMINI_API_KEY),
  supportsCode: (code) =>
    APP_LANGUAGE_CODES.includes(code) && !DIRECT_VOICE_ONLY.has(code),
  supportedCodes: () =>
    APP_LANGUAGE_CODES.filter((code) => !DIRECT_VOICE_ONLY.has(code)),
  notes: () => 'Gemini 4 Live Translate covers 72 of 76 app languages.',
  limits: {},
};

const palabraFake = {
  id: 'palabra',
  displayName: 'Palabra.ai',
  requiredEnv: ['PALABRA_API_KEY'],
  isConfigured: (env = process.env) => Boolean(env?.PALABRA_API_KEY),
  supportsCode: (code) =>
    Object.prototype.hasOwnProperty.call(PALABRA_LANGUAGES, code),
  supportedCodes: () => Object.keys(PALABRA_LANGUAGES),
  notes: () =>
    'Palabra.ai supports 47 of 76 app languages; Bangla is not supported yet.',
  limits: { concurrentStreams: 10 },
};

const providers = [geminiFake, palabraFake];
const bothKeys = { GEMINI_API_KEY: 'g', PALABRA_API_KEY: 'p' };
const geminiOnly = { GEMINI_API_KEY: 'g' };
const palabraOnly = { PALABRA_API_KEY: 'p' };

// --- pickActiveProvider ---
// Admin selection wins when configured.
{
  const picked = pickActiveProvider({
    providers,
    storedId: 'palabra',
    envValue: 'gemini',
    env: bothKeys,
  });
  assert.equal(picked.provider, palabraFake);
  assert.equal(picked.source, 'admin');
}

// Admin selection whose key is missing falls back to the env default.
{
  const picked = pickActiveProvider({
    providers,
    storedId: 'palabra',
    envValue: '',
    env: geminiOnly,
  });
  assert.equal(picked.provider, geminiFake);
  assert.equal(picked.source, 'env_fallback');
}

// Unknown stored id falls back to env.
{
  const picked = pickActiveProvider({
    providers,
    storedId: 'nope',
    envValue: 'gemini',
    env: geminiOnly,
  });
  assert.equal(picked.provider, geminiFake);
  assert.equal(picked.source, 'env_fallback');
}

// Env unset defaults to Gemini.
{
  const picked = pickActiveProvider({
    providers,
    storedId: null,
    envValue: '',
    env: geminiOnly,
  });
  assert.equal(picked.provider, geminiFake);
  assert.equal(picked.source, 'env');
}

// Env requests Palabra and its key is present.
{
  const picked = pickActiveProvider({
    providers,
    storedId: null,
    envValue: 'palabra',
    env: bothKeys,
  });
  assert.equal(picked.provider, palabraFake);
  assert.equal(picked.source, 'env');
}

// Env requests an unknown provider -> first configured provider.
{
  const picked = pickActiveProvider({
    providers,
    storedId: null,
    envValue: 'azure',
    env: bothKeys,
  });
  assert.equal(picked.provider, geminiFake);
  assert.equal(picked.source, 'fallback');
}

// Env requests a provider whose key is missing -> first configured provider.
{
  const picked = pickActiveProvider({
    providers,
    storedId: null,
    envValue: 'palabra',
    env: geminiOnly,
  });
  assert.equal(picked.provider, geminiFake);
  assert.equal(picked.source, 'fallback');
}

// No provider configured.
{
  const picked = pickActiveProvider({
    providers,
    storedId: 'palabra',
    envValue: 'palabra',
    env: {},
  });
  assert.equal(picked.provider, null);
  assert.equal(picked.source, 'none');
}

// --- providerForPair ---
assert.equal(providerForPair(palabraFake, 'hi', 'en'), palabraFake);
assert.equal(providerForPair(palabraFake, 'bn', 'en'), null);
assert.equal(providerForPair(palabraFake, 'en', 'bn'), null);
assert.equal(providerForPair(palabraFake, 'bn-IN', 'en'), null);
assert.equal(providerForPair(geminiFake, 'bn', 'en'), geminiFake);
assert.equal(providerForPair(null, 'bn', 'en'), null);
assert.equal(providerForPair(geminiFake, 'en', 'hi'), geminiFake);

// Same-language family pairs return null even when both codes are supported.
// Each fake uses only pairs it actually supports so the same-language guard
// (not unsupported-code rejection) is what returns null.
const sameFamilyPairsByProvider = new Map([
  [
    geminiFake,
    [
      ['bn', 'bn-IN'],
      ['en', 'en-GB'],
      ['pt', 'pt-PT'],
      ['zh', 'zh-TW'],
    ],
  ],
  [
    palabraFake,
    [
      ['en', 'en-GB'],
      ['es', 'es-MX'],
      ['pt', 'pt-PT'],
      ['zh', 'zh-TW'],
    ],
  ],
]);
for (const [provider, pairs] of sameFamilyPairsByProvider) {
  for (const [from, to] of pairs) {
    assert.equal(
      provider.supportsCode(from),
      true,
      `${provider.id} must support ${from} for the same-language guard test`
    );
    assert.equal(
      provider.supportsCode(to),
      true,
      `${provider.id} must support ${to} for the same-language guard test`
    );
    assert.equal(
      providerForPair(provider, from, to),
      null,
      `${provider.id} must reject same-language pair ${from} ⇄ ${to}`
    );
  }
}

// Provider ids are compared after trimming and lower-casing.
{
  const spacedGemini = { ...geminiFake, id: '  GeMiNi  ' };
  const spacedProviders = [spacedGemini, palabraFake];
  const admin = pickActiveProvider({
    providers: spacedProviders,
    storedId: ' gemini ',
    envValue: 'palabra',
    env: bothKeys,
  });
  assert.equal(admin.provider, spacedGemini);
  assert.equal(admin.source, 'admin');

  const envPicked = pickActiveProvider({
    providers: spacedProviders,
    storedId: null,
    envValue: ' GEMINI ',
    env: geminiOnly,
  });
  assert.equal(envPicked.provider, spacedGemini);
  assert.equal(envPicked.source, 'env');

  assert.deepEqual(
    validateProviderSelection(' GEMINI ', spacedProviders, geminiOnly),
    { ok: true, provider: spacedGemini }
  );
}

// Non-iterable/missing supportedCodes() must not throw.
{
  const broken = {
    ...geminiFake,
    id: 'broken',
    supportedCodes: () => undefined,
  };
  assert.deepEqual(providerCapabilities(broken), {
    provider: 'broken',
    languages: [],
  });
  const described = describeProvider(broken, geminiOnly);
  assert.equal(described.supportedCount, 0);
  assert.equal(described.totalCount, 76);

  const nonIterable = { ...broken, supportedCodes: () => 42 };
  assert.deepEqual(providerCapabilities(nonIterable), {
    provider: 'broken',
    languages: [],
  });
  assert.equal(describeProvider(nonIterable, geminiOnly).supportedCount, 0);

  const missing = { ...broken };
  delete missing.supportedCodes;
  assert.deepEqual(providerCapabilities(missing), {
    provider: 'broken',
    languages: [],
  });
  assert.equal(describeProvider(missing, geminiOnly).supportedCount, 0);
}

// --- providerCapabilities ---
assert.deepEqual(providerCapabilities(null), { provider: null, languages: [] });
{
  const caps = providerCapabilities(palabraFake);
  assert.equal(caps.provider, 'palabra');
  assert.deepEqual(caps.languages, palabraCodes);
  assert.equal(caps.languages.length, 47);
}

// --- validateProviderSelection ---
assert.deepEqual(
  validateProviderSelection('nope', providers, bothKeys),
  { ok: false, error: 'invalid_provider' }
);
assert.deepEqual(
  validateProviderSelection('palabra', providers, geminiOnly),
  { ok: false, error: 'not_configured' }
);
assert.deepEqual(
  validateProviderSelection('palabra', providers, palabraOnly),
  { ok: true, provider: palabraFake }
);

// --- describeProvider ---
{
  const described = describeProvider(palabraFake, palabraOnly);
  assert.equal(described.id, 'palabra');
  assert.equal(described.displayName, 'Palabra.ai');
  assert.equal(described.configured, true);
  assert.deepEqual(described.requiredEnv, ['PALABRA_API_KEY']);
  assert.equal(described.supportedCount, 47);
  assert.equal(described.totalCount, 76);
  assert.equal(typeof described.notes, 'string');
  assert.ok(described.notes.length > 0);
  assert.match(described.notes, /Bangla/);
  assert.deepEqual(described.limits, { concurrentStreams: 10 });
}
{
  const described = describeProvider(geminiFake, {});
  assert.equal(described.id, 'gemini');
  assert.equal(described.configured, false);
  assert.equal(described.supportedCount, 72);
  assert.equal(described.totalCount, 76);
  assert.ok(described.notes.length > 0);
}

console.log(
  `OK: ${APP_LANGUAGE_CODES.length} app languages, ` +
    `${palabraCodes.length} Palabra languages, registry helpers verified.`
);
