/**
 * Guards the provider-agnostic translation contract for live calls.
 *
 * Gemini 4 Live Translate is the default engine and covers 72 of the 76 app
 * languages; Palabra.ai covers 47 and is selected through the runtime
 * registry/admin setting. Unsupported pairs stay on direct voice.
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
  PROVIDERS,
  getProvider,
  providerForPair,
  resolveActiveProvider,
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

// Gemini covers exactly the 72 app codes outside the direct-voice-only set.
const translatedCodes = codes.filter((code) => geminiLanguageCode(code));
assert.equal(
  translatedCodes.length,
  72,
  `expected 72 Gemini-translated app languages, found ${translatedCodes.length}`
);
for (const code of codes) {
  if (DIRECT_VOICE_ONLY.has(code)) continue;
  assert.ok(
    translatedCodes.includes(code),
    `${code} must be a Gemini app target`
  );
}
assert.ok(translatedCodes.includes('bn'));
assert.ok(translatedCodes.includes('bn-IN'));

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

// Registered providers and their capability counts.
assert.deepEqual(
  PROVIDERS.map((provider) => provider.id),
  ['gemini', 'palabra']
);
const gemini = getProvider('gemini');
const palabra = getProvider('palabra');
assert.ok(gemini, 'gemini provider must be registered');
assert.ok(palabra, 'palabra provider must be registered');

assert.equal(gemini.supportedCodes().length, 72);
assert.equal(gemini.supportedCodes().includes('bn'), true);
assert.equal(gemini.supportedCodes().includes('bn-IN'), true);
assert.equal(palabra.supportedCodes().length, 47);
assert.equal(palabra.supportedCodes().includes('bn'), false);
assert.equal(palabra.supportedCodes().includes('bn-IN'), false);

// Default runtime resolution: Gemini from env when TRANSLATION_PROVIDER is unset.
{
  const resolved = await resolveActiveProvider({
    env: { GEMINI_API_KEY: 'test-gemini-key' },
  });
  assert.equal(
    resolved.provider,
    gemini,
    'default provider must be Gemini when configured'
  );
  assert.equal(resolved.source, 'env');
}

// A stale dashboard/env value alone must not bring Azure back.
{
  const resolved = await resolveActiveProvider({
    env: { GEMINI_API_KEY: 'test-gemini-key', TRANSLATION_PROVIDER: 'azure' },
  });
  assert.equal(resolved.provider, gemini);
  assert.equal(resolved.source, 'fallback');
}

// Pair capabilities are per provider, never global.
assert.equal(providerForPair(palabra, 'bn', 'en'), null);
assert.equal(providerForPair(palabra, 'en', 'bn'), null);
assert.equal(providerForPair(palabra, 'bn-IN', 'en'), null);
assert.equal(providerForPair(palabra, 'hi', 'en'), palabra);
assert.equal(providerForPair(palabra, 'en', 'hi'), palabra);
assert.equal(providerForPair(gemini, 'bn', 'en'), gemini);
assert.equal(providerForPair(gemini, 'bn-IN', 'en'), gemini);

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
    providerForPair(gemini, from, to),
    gemini,
    `${from} -> ${to} must be translatable by Gemini`
  );
}

// Any non-direct-voice app language <-> English must resolve to Gemini in both
// directions.
for (const code of codes) {
  if (normaliseCode(code) === 'en') continue;
  if (DIRECT_VOICE_ONLY.has(code)) continue;
  assert.equal(
    providerForPair(gemini, code, 'en'),
    gemini,
    `${code} -> en must be translatable by Gemini`
  );
  assert.equal(
    providerForPair(gemini, 'en', code),
    gemini,
    `en -> ${code} must be translatable by Gemini`
  );
}

// Unsupported targets must fall back to direct voice instead of a failed setup.
assert.equal(providerForPair(gemini, 'as', 'en'), null);
assert.equal(providerForPair(gemini, 'en', 'yo'), null);

// Azure is gone from the relay and its SDK is not a dependency. Assert the
// whole server file, including the public privacy policy copy.
const relaySource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.doesNotMatch(
  relaySource,
  /azure/i,
  'server code must not reference Azure'
);

// Relay wiring: pin-aware provider resolution, pre-session pair check (so
// unsupported pairs stay direct voice and unbilled), generic session audio
// forwarding and pin cleanup.
assert.match(relaySource, /async function initTranslationSession\(/);
assert.match(relaySource, /getCallProviderPin\(activeCallId\)/);
assert.match(
  relaySource,
  /const effectiveId = pinCallProvider\(activeCallId, provider\.id\);/
);
assert.match(
  relaySource,
  /const effectiveProvider = getProvider\(effectiveId\);/
);
assert.match(
  relaySource,
  /if \(effectiveProvider\) \{[\s\S]{0,160}provider = effectiveProvider;/
);
const effectivePinIndex = relaySource.indexOf(
  'const effectiveProvider = getProvider(effectiveId);'
);
assert.ok(effectivePinIndex > 0, 'effective pinned provider lookup must exist');
assert.ok(
  effectivePinIndex < relaySource.indexOf('const pairProvider = providerForPair('),
  'pair check must use the effective pinned provider'
);
assert.ok(
  effectivePinIndex < relaySource.indexOf('provider.createSession('),
  'session creation must use the effective pinned provider'
);
assert.ok(
  relaySource.indexOf('providerForPair(') <
    relaySource.indexOf('provider.createSession('),
  'pair capability check must run before creating a provider session'
);
assert.match(
  relaySource,
  /onReady: \(\) => \{[\s\S]{0,180}isTranslationReady = true;\s*handleUpstreamReady\(\);/
);
assert.match(relaySource, /code: 'TRANSLATION_UNAVAILABLE'/);
assert.ok(
  (relaySource.match(/translationSession\.sendAudio\(/g) || []).length >= 2,
  'binary and base64 audio must both forward through translationSession'
);
assert.match(relaySource, /clearCallProviderPin\(key\)/);
assert.match(relaySource, /sweepCallProviderPins\(\)/);

// Stale-init/session guards: a superseding init or connection cleanup must
// invalidate in-flight provider lookups, session creation and old callbacks.
assert.match(
  relaySource,
  /let translationInitGeneration = 0;/,
  'connection must track a translation init generation'
);
assert.match(
  relaySource,
  /const initGeneration = \+\+translationInitGeneration;/,
  'initTranslationSession must bump the generation at entry'
);
assert.match(
  relaySource,
  /function cleanup\(code\) \{[\s\S]{0,160}translationInitGeneration \+= 1;/,
  'cleanup must invalidate in-flight init generations'
);
const resolveAwaitIndex = relaySource.indexOf(
  'const resolved = await resolveActiveProvider({ db: firestoreDb });'
);
assert.ok(resolveAwaitIndex > 0, 'provider resolution await must exist');
assert.match(
  relaySource.slice(resolveAwaitIndex, resolveAwaitIndex + 450),
  /if \([\s\S]{0,120}initGeneration !== translationInitGeneration[\s\S]{0,80}isClosing[\s\S]{0,100}clientWs\.readyState !== WebSocket\.OPEN/,
  'provider lookup await must re-check generation, closing and socket state'
);
assert.match(
  relaySource,
  /const session = provider\.createSession\(/,
  'initTranslationSession must capture the created session identity'
);
assert.match(
  relaySource,
  /if \([\s\S]{0,160}initGeneration !== translationInitGeneration[\s\S]{0,160}session\.stop\(\);[\s\S]{0,160}translationSession = session;/,
  'stale or closing init must stop its new session before assigning'
);
assert.ok(
  (relaySource.match(
    /if \(translationSession !== session \|\| initGeneration !== translationInitGeneration\) \{?\s*return;/g
  ) || []).length >= 7,
  'every session callback must reject superseded sessions'
);
assert.match(
  relaySource,
  /await session\.start\(\);[\s\S]{0,300}initGeneration !== translationInitGeneration[\s\S]{0,120}isClosing/,
  'post-start await must re-check generation and closing'
);
const packageJson = JSON.parse(
  fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);
assert.equal(
  Object.prototype.hasOwnProperty.call(
    packageJson.dependencies || {},
    'microsoft-cognitiveservices-speech-sdk'
  ),
  false,
  'Azure Speech SDK must not be a dependency'
);
assert.equal(
  Object.prototype.hasOwnProperty.call(
    packageJson.devDependencies || {},
    'microsoft-cognitiveservices-speech-sdk'
  ),
  false,
  'Azure Speech SDK must not be a dev dependency'
);

// Provider adapters own their upstream socket creation and URLs.
const geminiSource = fs.readFileSync(
  new URL('../services/translation/providers/gemini.js', import.meta.url),
  'utf8'
);
assert.match(
  geminiSource,
  /geminiSocketOptions\(\)/,
  'Gemini provider must pin its upstream socket to IPv4'
);
assert.match(
  geminiSource,
  /generativelanguage\.googleapis\.com/,
  'Gemini provider must own the upstream URL'
);
const palabraSource = fs.readFileSync(
  new URL('../services/translation/providers/palabra.js', import.meta.url),
  'utf8'
);
assert.match(
  palabraSource,
  /streaming\.palabra\.ai/,
  'Palabra provider must own the upstream URL'
);

console.log(
  `OK: ${codes.length} app languages, ${translatedCodes.length} Gemini targets, ` +
    `47 Palabra targets, ${DIRECT_VOICE_ONLY.size} direct-voice only; ` +
    `${pairs.length} sample pairs verified.`
);
