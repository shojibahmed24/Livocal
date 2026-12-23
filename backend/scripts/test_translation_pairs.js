/**
 * Guards the provider-agnostic translation contract for live calls.
 *
 * Gemini 4 Live Translate is the default engine and covers 72 of the 76 app
 * languages; Palabra.ai covers 47 and Soniox covers 58, selected through the
 * runtime registry/admin setting. Unsupported pairs and same-language family
 * pairs stay on direct voice.
 *
 * Run: node scripts/test_translation_pairs.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SAME_LANGUAGE_DIRECT_MESSAGE } from '../services/translation/app_languages.js';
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
import { sonioxProvider } from '../services/translation/providers/soniox.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function importedNamesFrom(sourceText, modulePath) {
  const escaped = modulePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = [
    ...sourceText.matchAll(
      new RegExp(
        `import\\s*\\{([^}]*)\\}\\s*from\\s*['"]\\./${escaped}['"]`,
        'g'
      )
    ),
  ];
  const names = new Set();
  for (const match of matches) {
    for (const part of match[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0].trim();
      if (name) names.add(name);
    }
  }
  return names;
}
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
  ['gemini', 'palabra', 'soniox']
);
const gemini = getProvider('gemini');
const palabra = getProvider('palabra');
const soniox = getProvider('soniox');
assert.ok(gemini, 'gemini provider must be registered');
assert.ok(palabra, 'palabra provider must be registered');
assert.ok(soniox, 'soniox provider must be registered');
assert.equal(soniox, sonioxProvider);

assert.equal(gemini.supportedCodes().length, 72);
assert.equal(gemini.supportedCodes().includes('bn'), true);
assert.equal(gemini.supportedCodes().includes('bn-IN'), true);
assert.equal(palabra.supportedCodes().length, 47);
assert.equal(palabra.supportedCodes().includes('bn'), false);
assert.equal(palabra.supportedCodes().includes('bn-IN'), false);
assert.equal(soniox.supportedCodes().length, 58);
for (const code of [
  'bn', 'bn-IN', 'en-GB', 'gu', 'kn', 'ml', 'mr', 'ta', 'te',
]) {
  assert.equal(
    soniox.supportedCodes().includes(code),
    true,
    `Soniox must support ${code}`
  );
}
for (const code of ['zh-TW', 'pa', 'ne']) {
  assert.equal(
    soniox.supportedCodes().includes(code),
    false,
    `Soniox must not support ${code}`
  );
}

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

// Explicit env selection of Soniox when its key is configured.
{
  const resolved = await resolveActiveProvider({
    env: { SONIOX_API_KEY: 'test-soniox-key', TRANSLATION_PROVIDER: 'soniox' },
  });
  assert.equal(resolved.provider, soniox);
  assert.equal(resolved.source, 'env');
}

// Pair capabilities are per provider, never global.
assert.equal(providerForPair(palabra, 'bn', 'en'), null);
assert.equal(providerForPair(palabra, 'en', 'bn'), null);
assert.equal(providerForPair(palabra, 'bn-IN', 'en'), null);
assert.equal(providerForPair(palabra, 'hi', 'en'), palabra);
assert.equal(providerForPair(palabra, 'en', 'hi'), palabra);
assert.equal(providerForPair(gemini, 'bn', 'en'), gemini);
assert.equal(providerForPair(gemini, 'bn-IN', 'en'), gemini);
assert.equal(providerForPair(soniox, 'bn', 'en'), soniox);
assert.equal(providerForPair(soniox, 'bn-IN', 'hi'), soniox);
assert.equal(providerForPair(soniox, 'pa', 'en'), null);

// Same-language family pairs (dialect/script variants) must never be sent to
// any provider, even when both codes are supported individually.
for (const provider of [gemini, palabra, soniox]) {
  for (const [from, to] of [
    ['bn', 'bn-IN'],
    ['en', 'en-GB'],
    ['pt', 'pt-PT'],
    ['zh', 'zh-TW'],
  ]) {
    assert.equal(
      providerForPair(provider, from, to),
      null,
      `${provider.id} must reject same-language family pair ${from} ⇄ ${to}`
    );
  }
}
// Confirm the guard fires for providers that otherwise support both codes.
assert.equal(
  gemini.supportsCode('bn') && gemini.supportsCode('bn-IN'),
  true
);
assert.equal(
  palabra.supportsCode('en-GB') && palabra.supportsCode('en'),
  true
);
assert.equal(
  soniox.supportsCode('bn') && soniox.supportsCode('bn-IN'),
  true
);
assert.equal(
  gemini.supportsCode('zh') && gemini.supportsCode('zh-TW'),
  true
);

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
const billingSessionsSource = fs.readFileSync(
  new URL('../services/calls/billing_sessions.js', import.meta.url),
  'utf8'
);
assert.match(billingSessionsSource, /clearCallProviderPin\(key\)/);
assert.match(relaySource, /sweepCallProviderPins\(\)/);

// Shared Firestore pins across relay instances: local map remains the fast
// cache, every call leg reserves/reads/clears the shared pin and expired docs
// are swept on the existing 10-minute interval.
const sharedPinImports = importedNamesFrom(
  relaySource,
  'services/translation/shared_pin.js'
);
assert.ok(
  [
    'clearSharedCallProviderPin',
    'getSharedCallProviderPin',
    'reserveSharedCallProviderPin',
    'sweepSharedCallProviderPins',
  ].every((name) => sharedPinImports.has(name)),
  'server must import the shared pin helpers'
);
assert.match(
  billingSessionsSource,
  /function finalizeBillingSession\(key\) \{[\s\S]{0,180}clearCallProviderPin\(key\);\s*void clearSharedCallProviderPin\(firestoreDb, key\);/,
  'finalizeBillingSession must clear the shared pin fire-and-forget'
);
assert.match(
  relaySource,
  /clearCallProviderPin\(activeCallId \|\| sessionKey\);\s*void clearSharedCallProviderPin\(\s*firestoreDb,\s*activeCallId \|\| sessionKey\s*\);/,
  'call_ended/hangup must clear the shared pin fire-and-forget'
);
assert.match(
  relaySource,
  /sweepCallProviderPins\(\);[\s\S]{0,140}if \(firestoreDb\) \{\s*void sweepSharedCallProviderPins\(firestoreDb\);\s*\}/,
  'pin sweep interval must also sweep shared pins when Firestore is ready'
);

// Per-provider billing: the winning provider is tracked per connection,
// stamped on the call doc and passed into billing rates. Cleanup resets it.
assert.match(relaySource, /let activeTranslationProviderId = null;/);
assert.match(
  relaySource,
  /function cleanup\(code\) \{[\s\S]{0,700}activeTranslationProviderId = null;/
);
assert.match(
  relaySource,
  /translationProvider:\s*providerId,/
);
assert.match(
  relaySource,
  /billingRatesFromPacks\(await getBillingPacks\(\), providerId\)/
);

// Same-language early guard: placed inside initTranslationSession() right
// after the old session reset and before any pin/provider resolution, pair
// check or session creation, so same-language calls never touch a provider.
assert.equal(
  SAME_LANGUAGE_DIRECT_MESSAGE,
  'Same-language calls use direct voice.'
);
assert.match(
  relaySource,
  /import \{[^}]*SAME_LANGUAGE_DIRECT_MESSAGE[^}]*isSameLanguageFamily[^}]*\} from '\.\/services\/translation\/app_languages\.js';/
);
const initBlockMatch = relaySource.match(
  /async function initTranslationSession\(\) \{[\s\S]*?\r?\n  \}\r?\n\}\);/
);
assert.ok(initBlockMatch, 'initTranslationSession body must exist');
const initBlock = initBlockMatch[0];
const sameLanguageIndex = initBlock.indexOf(
  'isSameLanguageFamily(sessionConfig.langA.code, sessionConfig.langB.code)'
);
assert.ok(sameLanguageIndex > 0, 'same-language guard must exist');
assert.ok(
  initBlock.indexOf('isTranslationReady = false;') < sameLanguageIndex,
  'same-language guard must run after resetting translation readiness'
);
for (const needle of [
  'getCallProviderPin(activeCallId)',
  'getSharedCallProviderPin(',
  'reserveSharedCallProviderPin(',
  'resolveActiveProvider(',
  'pinCallProvider(',
  'providerForPair(',
  'provider.createSession(',
]) {
  const index = initBlock.indexOf(needle);
  assert.ok(index > 0, `initTranslationSession must contain ${needle}`);
  assert.ok(
    sameLanguageIndex < index,
    `same-language guard must appear before ${needle}`
  );
}
assert.match(
  initBlock,
  /if \(localPinnedId && !validLocalPinId && activeCallId\) \{\s*clearCallProviderPin\(activeCallId\);\s*\}/,
  'invalid cached local pin must be cleared before resolution'
);
assert.match(
  initBlock,
  /if \(validLocalPinId\) \{[\s\S]{0,520}reserveSharedCallProviderPin\(\s*firestoreDb,\s*activeCallId,\s*validLocalPinId,\s*Date\.now\(\),\s*isRegisteredProvider\s*\)/,
  'valid local pin cache must be reserved in the shared store (first writer wins)'
);
assert.match(
  initBlock,
  /else if \(activeCallId && firestoreDb\) \{[\s\S]{0,220}getSharedCallProviderPin\(\s*firestoreDb,\s*activeCallId\s*\)/,
  'missing local pin must read the shared pin'
);
assert.match(
  initBlock,
  /reserveSharedCallProviderPin\(\s*firestoreDb,\s*activeCallId,\s*provider\.id,\s*Date\.now\(\),\s*isRegisteredProvider\s*\)/,
  'new call provider resolution must reserve the shared pin with a registered-provider check'
);
assert.match(
  initBlock,
  /clearCallProviderPin\(activeCallId\);\s*pinCallProvider\(activeCallId, effectivePinId\);/,
  'shared effective pin must update the local mirror'
);
assert.match(
  initBlock,
  /clearCallProviderPin\(activeCallId\);\s*pinCallProvider\(activeCallId, effectiveId\);/,
  'new call shared effective pin must update the local mirror'
);
assert.match(
  initBlock,
  /type: 'error',\s*code: 'LANG_UNSUPPORTED',\s*message: SAME_LANGUAGE_DIRECT_MESSAGE/
);
assert.match(
  initBlock.slice(sameLanguageIndex, sameLanguageIndex + 700),
  /SAME_LANGUAGE_DIRECT_MESSAGE[\s\S]{0,100}\}\s*\)\s*\);\s*\}\s*return;/
);
assert.match(
  initBlock,
  /activeTranslationProviderId = normalizeProviderId\(provider\.id\);/
);
const activeProviderAssignIndex = initBlock.indexOf(
  'activeTranslationProviderId = normalizeProviderId(provider.id);'
);
assert.ok(activeProviderAssignIndex > 0, 'provider id must be recorded');
assert.ok(
  initBlock.indexOf('const pairProvider = providerForPair(') <
    activeProviderAssignIndex &&
    activeProviderAssignIndex < initBlock.indexOf('provider.createSession('),
  'provider id must be recorded after pair check and before session creation'
);

// Server-provider error codes are allow-list mapped to app-safe generic codes.
assert.match(
  relaySource,
  /import \{ normalizeProviderErrorCode \} from '\.\/services\/translation\/errors\.js';/
);
assert.match(
  relaySource,
  /const sendProviderError = \(err\) => \{[\s\S]{0,300}const code = normalizeProviderErrorCode\(err\?\.code\);/
);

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
function assertStaleGuardAfterSharedAwait(pattern, label, expectedCount) {
  const matches = [...initBlock.matchAll(pattern)];
  assert.equal(
    matches.length,
    expectedCount,
    `expected ${expectedCount} ${label} await(s) in initTranslationSession`
  );
  for (const match of matches) {
    const after = initBlock.slice(
      match.index + match[0].length,
      match.index + match[0].length + 520
    );
    assert.match(
      after,
      /initGeneration !== translationInitGeneration[\s\S]{0,80}isClosing[\s\S]{0,120}clientWs\.readyState !== WebSocket\.OPEN/,
      `${label} await must re-check generation, closing and socket state`
    );
  }
}
assertStaleGuardAfterSharedAwait(
  /await reserveSharedCallProviderPin\(/g,
  'shared pin reserve',
  2
);
assertStaleGuardAfterSharedAwait(
  /await getSharedCallProviderPin\(/g,
  'shared pin read',
  1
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
const rulesSource = fs.readFileSync(
  new URL('../../firestore.rules', import.meta.url),
  'utf8'
);
const sharedPinRuleBlock = (
  rulesSource.match(
    /^    match \/call_provider_pins\/\{callId\} \{[\s\S]*?^    \}/m
  ) || ['']
)[0];
assert.ok(
  sharedPinRuleBlock,
  'call_provider_pins must have a top-level rules match block'
);
assert.match(
  sharedPinRuleBlock,
  /allow read, write: if false;/,
  'call_provider_pins must deny all client read/write access'
);
const packageJson = JSON.parse(
  fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);
assert.equal(
  packageJson.scripts?.['test:shared-pins'],
  'node scripts/test_shared_pins.js',
  'package.json must expose test:shared-pins'
);
const ciWorkflow = fs.readFileSync(
  new URL('../../.github/workflows/flutter_ci.yml', import.meta.url),
  'utf8'
);
assert.match(
  ciWorkflow,
  /for f in scripts\/test_\*\.js[\s\S]*node "\$f"/,
  'CI must run all backend test suites (including shared pin checks)'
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
const sonioxSource = fs.readFileSync(
  new URL('../services/translation/providers/soniox.js', import.meta.url),
  'utf8'
);
for (const [name, providerSource] of [
  ['gemini', geminiSource],
  ['palabra', palabraSource],
  ['soniox', sonioxSource],
]) {
  assert.match(
    providerSource,
    /SAME_LANGUAGE_DIRECT_MESSAGE/,
    `${name} provider must use the shared same-language message constant`
  );
}

console.log(
  `OK: ${codes.length} app languages, ${translatedCodes.length} Gemini targets, ` +
    `47 Palabra targets, 58 Soniox targets, ${DIRECT_VOICE_ONLY.size} ` +
    `direct-voice only; ${pairs.length} sample pairs verified.`
);
