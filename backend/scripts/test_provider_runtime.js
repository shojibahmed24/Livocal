/**
 * Guards runtime translation provider resolution: Firestore setting cache,
 * active provider resolution, capabilities, selection validation, provider
 * descriptions and per-call provider pinning.
 *
 * Uses a fake in-memory Firestore and fake env objects; no network or keys.
 *
 * Run: node scripts/test_provider_runtime.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { APP_LANGUAGE_CODES } from '../services/translation/app_languages.js';
import { sanitizeLogText } from '../services/translation/log_safety.js';
import {
  MAX_CALL_PINS,
  PIN_TTL_MS,
  PROVIDER_SETTING_DOC,
  PROVIDERS,
  _resetCallPinsForTests,
  clearCallProviderPin,
  describeProviders,
  getActiveCapabilities,
  getCallProviderPin,
  getProvider,
  getStoredProvider,
  invalidateProviderCache,
  invalidateStoredProviderCache,
  pinCallProvider,
  providerCapabilities,
  resetStoredProvider,
  resolveActiveProvider,
  saveStoredProvider,
  sweepCallProviderPins,
  validateProviderSelection,
} from '../services/translation/index.js';

function createFakeDb() {
  const collections = new Map();
  const mapFor = (name) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  };
  return {
    collections,
    collection(name) {
      return {
        doc(id) {
          return {
            async get() {
              const data = mapFor(name).get(id);
              return {
                exists: data !== undefined,
                data: () =>
                  data === undefined ? undefined : { ...data },
              };
            },
            async set(value, options = {}) {
              const map = mapFor(name);
              const previous = options.merge ? map.get(id) || {} : {};
              map.set(id, { ...previous, ...value });
            },
            async delete() {
              mapFor(name).delete(id);
            },
          };
        },
      };
    },
  };
}

const storedDoc = (db) =>
  db.collections.get('system_config')?.get(PROVIDER_SETTING_DOC) || null;

function assertIsoTimestamp(value, label) {
  assert.equal(typeof value, 'string', `${label} must be a string`);
  assert.equal(
    Number.isNaN(Date.parse(value)),
    false,
    `${label} must parse as a timestamp`
  );
  assert.match(
    value,
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    `${label} must be an ISO timestamp`
  );
}

async function captureWarnings(run) {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => {
    warnings.push(args.map(String).join(' '));
  };
  try {
    const result = await run();
    return { result, warnings };
  } finally {
    console.warn = originalWarn;
  }
}

const DIRECT_VOICE_ONLY = new Set(['as', 'or', 'ps', 'yo']);
const expectedGeminiCodes = APP_LANGUAGE_CODES.filter(
  (code) => !DIRECT_VOICE_ONLY.has(code)
);

// --- Log safety helper ---
assert.equal(sanitizeLogText(null), '');
assert.equal(sanitizeLogText(undefined), '');
assert.equal(sanitizeLogText(123), '123');
assert.equal(sanitizeLogText('plain text'), 'plain text');
assert.equal(sanitizeLogText('line1\r\nline2\nline3'), 'line1 line2 line3');
assert.equal(sanitizeLogText('a\rb\nc', 3), 'a b');
assert.equal(sanitizeLogText('x'.repeat(200)).length, 120);
assert.equal(sanitizeLogText('abcdef', 4), 'abcd');

// --- Runtime registry exports ---
assert.deepEqual(
  PROVIDERS.map((provider) => provider.id),
  ['gemini', 'palabra', 'soniox']
);
assert.equal(getProvider('gemini'), PROVIDERS[0]);
assert.equal(getProvider(' PALABRA '), PROVIDERS[1]);
assert.equal(getProvider(' SONIOX '), PROVIDERS[2]);
assert.equal(getProvider('azure'), null);
assert.equal(getProvider(''), null);
assert.deepEqual(providerCapabilities(null), { provider: null, languages: [] });

// --- Stored provider setting cache ---
{
  invalidateStoredProviderCache();
  const db = createFakeDb();
  assert.equal(await getStoredProvider(null), null);
  assert.equal(await getStoredProvider(db, { fresh: true }), null);

  await saveStoredProvider(db, 'palabra');
  const saved = storedDoc(db);
  assert.ok(saved, 'saveStoredProvider must write the setting doc');
  assert.deepEqual(Object.keys(saved).sort(), [
    'provider',
    'updatedAt',
    'updatedBy',
  ]);
  assert.equal(saved.provider, 'palabra');
  assert.equal(saved.updatedBy, 'admin');
  assertIsoTimestamp(saved.updatedAt, 'stored updatedAt');
  assert.equal(await getStoredProvider(db, { fresh: true }), 'palabra');

  // A second read without fresh uses the 30 s cache despite external writes.
  storedDoc(db).provider = 'gemini';
  assert.equal(await getStoredProvider(db), 'palabra');
  assert.equal(await getStoredProvider(db, { fresh: true }), 'gemini');

  storedDoc(db).provider = 'palabra';
  assert.equal(
    await getStoredProvider(db),
    'gemini',
    'fresh read must refresh the cache'
  );
  invalidateStoredProviderCache();
  assert.equal(await getStoredProvider(db), 'palabra');

  await resetStoredProvider(db);
  assert.equal(storedDoc(db), null);
  assert.equal(await getStoredProvider(db), null);
  assert.equal(await getStoredProvider(db, { fresh: true }), null);
}

// Normalisation: stored ids are trimmed and lower-cased.
{
  const mixedCase = createFakeDb();
  mixedCase.collections.set(
    'system_config',
    new Map([[PROVIDER_SETTING_DOC, { provider: '  PaLaBrA  ' }]])
  );
  const blank = createFakeDb();
  blank.collections.set(
    'system_config',
    new Map([[PROVIDER_SETTING_DOC, { provider: '   ' }]])
  );
  const missing = createFakeDb();
  missing.collections.set(
    'system_config',
    new Map([[PROVIDER_SETTING_DOC, { updatedBy: 'admin' }]])
  );
  invalidateStoredProviderCache();
  assert.equal(await getStoredProvider(mixedCase, { fresh: true }), 'palabra');
  assert.equal(await getStoredProvider(blank, { fresh: true }), null);
  assert.equal(await getStoredProvider(missing, { fresh: true }), null);
}

// Read errors fall back to the last cached value and log a warning.
{
  invalidateStoredProviderCache();
  const data = new Map([[PROVIDER_SETTING_DOC, { provider: 'palabra' }]]);
  let fail = false;
  const db = {
    collection() {
      return {
        doc(id) {
          return {
            async get() {
              if (fail) throw new Error('firestore read failed');
              const value = data.get(id);
              return {
                exists: value !== undefined,
                data: () => (value === undefined ? undefined : { ...value }),
              };
            },
          };
        },
      };
    },
  };

  assert.equal(await getStoredProvider(db, { fresh: true }), 'palabra');
  fail = true;
  const cached = await captureWarnings(() =>
    getStoredProvider(db, { fresh: true })
  );
  assert.equal(cached.result, 'palabra');
  assert.equal(cached.warnings.length, 1);
  assert.match(cached.warnings[0], /stored provider setting/i);

  invalidateStoredProviderCache();
  const uncached = await captureWarnings(() =>
    getStoredProvider(db, { fresh: true })
  );
  assert.equal(uncached.result, null);
  assert.equal(uncached.warnings.length, 1);
}

// Warnings strip CR/LF and cap untrusted stored ids and Firestore errors.
{
  invalidateProviderCache();
  const db = createFakeDb();
  await saveStoredProvider(db, `bad\nforged ${'x'.repeat(200)}`);
  const resolved = await captureWarnings(() =>
    resolveActiveProvider({ db, fresh: true, env: { GEMINI_API_KEY: 'k' } })
  );
  assert.equal(resolved.result.provider, PROVIDERS[0]);
  assert.equal(resolved.warnings.length, 1);
  assert.equal(/[\r\n]/.test(resolved.warnings[0]), false);
  assert.ok(resolved.warnings[0].includes('bad forged'));
  assert.equal(resolved.warnings[0].includes('x'.repeat(125)), false);
  assert.ok(resolved.warnings[0].length < 220);
}
{
  invalidateStoredProviderCache();
  const db = {
    collection() {
      return {
        doc() {
          return {
            async get() {
              throw new Error(`boom\nforged ${'y'.repeat(200)}`);
            },
          };
        },
      };
    },
  };
  const failed = await captureWarnings(() =>
    getStoredProvider(db, { fresh: true })
  );
  assert.equal(failed.result, null);
  assert.equal(failed.warnings.length, 1);
  assert.equal(/[\r\n]/.test(failed.warnings[0]), false);
  assert.ok(failed.warnings[0].includes('boom forged'));
  assert.equal(failed.warnings[0].includes('y'.repeat(125)), false);
}

// --- getActiveCapabilities / resolveActiveProvider ---
{
  invalidateProviderCache();
  const env = { GEMINI_API_KEY: 'k' };
  const resolved = await resolveActiveProvider({ env });
  assert.equal(resolved.provider, PROVIDERS[0]);
  assert.equal(resolved.source, 'env');
  assert.equal(resolved.storedProvider, null);

  const caps = await getActiveCapabilities({ env });
  assert.equal(caps.provider, 'gemini');
  assert.equal(caps.languages.length, 72);
  assert.deepEqual(caps.languages, expectedGeminiCodes);
  assert.ok(caps.languages.includes('bn'));
  assert.ok(caps.languages.includes('bn-IN'));
  assert.ok(caps.languages.includes('en-GB'));
  for (const code of DIRECT_VOICE_ONLY) {
    assert.equal(caps.languages.includes(code), false, `${code} is direct voice`);
  }
  assertIsoTimestamp(caps.updatedAt, 'capabilities.updatedAt');
}

{
  invalidateProviderCache();
  const env = {
    GEMINI_API_KEY: 'k',
    PALABRA_API_KEY: 'p',
    TRANSLATION_PROVIDER: 'palabra',
  };
  const resolved = await resolveActiveProvider({ env });
  assert.equal(resolved.provider, PROVIDERS[1]);
  assert.equal(resolved.source, 'env');
  assert.equal(resolved.storedProvider, null);

  const caps = await getActiveCapabilities({ env });
  assert.equal(caps.provider, 'palabra');
  assert.equal(caps.languages.length, 47);
  assert.equal(caps.languages.includes('bn'), false);
  assert.equal(caps.languages.includes('bn-IN'), false);
  assert.ok(caps.languages.includes('hi'));
  assert.ok(caps.languages.includes('en-GB'));
  assertIsoTimestamp(caps.updatedAt, 'capabilities.updatedAt');
}

// Soniox selected via env with all three keys configured.
{
  invalidateProviderCache();
  const env = {
    GEMINI_API_KEY: 'g',
    PALABRA_API_KEY: 'p',
    SONIOX_API_KEY: 's',
    TRANSLATION_PROVIDER: 'soniox',
  };
  const resolved = await resolveActiveProvider({ env });
  assert.equal(resolved.provider, PROVIDERS[2]);
  assert.equal(resolved.source, 'env');
  assert.equal(resolved.storedProvider, null);

  const caps = await getActiveCapabilities({ env });
  assert.equal(caps.provider, 'soniox');
  assert.equal(caps.languages.length, 58);
  assert.ok(caps.languages.includes('bn'));
  assert.ok(caps.languages.includes('bn-IN'));
  assert.ok(caps.languages.includes('en-GB'));
  assert.equal(caps.languages.includes('zh-TW'), false);
  assert.equal(caps.languages.includes('pa'), false);
  assert.equal(caps.languages.includes('ne'), false);
  assertIsoTimestamp(caps.updatedAt, 'capabilities.updatedAt');
}

// Only the Soniox key configured with a blank env selection falls back to it.
{
  invalidateProviderCache();
  const env = { SONIOX_API_KEY: 's', TRANSLATION_PROVIDER: '' };
  const resolved = await resolveActiveProvider({ env });
  assert.equal(resolved.provider, PROVIDERS[2]);
  assert.equal(resolved.source, 'fallback');
  assert.equal(resolved.storedProvider, null);

  const caps = await getActiveCapabilities({ env });
  assert.equal(caps.provider, 'soniox');
  assert.equal(caps.languages.length, 58);
  assertIsoTimestamp(caps.updatedAt, 'capabilities.updatedAt');
}

// Stored admin selection wins over env when its provider is configured.
{
  invalidateProviderCache();
  const db = createFakeDb();
  await saveStoredProvider(db, 'palabra');
  const env = {
    GEMINI_API_KEY: 'k',
    PALABRA_API_KEY: 'p',
    TRANSLATION_PROVIDER: 'gemini',
  };
  const resolved = await resolveActiveProvider({ db, fresh: true, env });
  assert.equal(resolved.provider, PROVIDERS[1]);
  assert.equal(resolved.source, 'admin');
  assert.equal(resolved.storedProvider, 'palabra');

  const caps = await getActiveCapabilities({ db, fresh: true, env });
  assert.equal(caps.provider, 'palabra');
  assert.equal(caps.languages.length, 47);
  assert.equal(caps.languages.includes('bn'), false);
  assertIsoTimestamp(caps.updatedAt, 'capabilities.updatedAt');
}

// Stored provider missing its key falls back to the env default.
{
  invalidateProviderCache();
  const db = createFakeDb();
  await saveStoredProvider(db, 'palabra');
  const env = { GEMINI_API_KEY: 'k' };

  const resolved = await captureWarnings(() =>
    resolveActiveProvider({ db, fresh: true, env })
  );
  assert.equal(resolved.result.provider, PROVIDERS[0]);
  assert.equal(resolved.result.source, 'env_fallback');
  assert.equal(resolved.result.storedProvider, 'palabra');
  assert.equal(resolved.warnings.length, 1);
  assert.match(resolved.warnings[0], /palabra/);

  const caps = await captureWarnings(() =>
    getActiveCapabilities({ db, fresh: true, env })
  );
  assert.equal(caps.result.provider, 'gemini');
  assert.equal(caps.result.languages.length, 72);
  assert.equal(caps.warnings.length, 1);
  assertIsoTimestamp(caps.result.updatedAt, 'capabilities.updatedAt');
}

// Unknown stored provider id falls back to the env default.
{
  invalidateProviderCache();
  const db = createFakeDb();
  await saveStoredProvider(db, 'foo');
  const env = { GEMINI_API_KEY: 'k' };

  const resolved = await captureWarnings(() =>
    resolveActiveProvider({ db, fresh: true, env })
  );
  assert.equal(resolved.result.provider, PROVIDERS[0]);
  assert.equal(resolved.result.source, 'env_fallback');
  assert.equal(resolved.result.storedProvider, 'foo');
  assert.equal(resolved.warnings.length, 1);
  assert.match(resolved.warnings[0], /foo/);

  const caps = await captureWarnings(() =>
    getActiveCapabilities({ db, fresh: true, env })
  );
  assert.equal(caps.result.provider, 'gemini');
  assert.equal(caps.result.languages.length, 72);
  assertIsoTimestamp(caps.result.updatedAt, 'capabilities.updatedAt');
}

// No provider configured at all -> translation unavailable, empty list.
{
  invalidateProviderCache();
  const resolved = await resolveActiveProvider({ env: {} });
  assert.equal(resolved.provider, null);
  assert.equal(resolved.source, 'none');
  assert.equal(resolved.storedProvider, null);

  const caps = await getActiveCapabilities({ env: {} });
  assert.equal(caps.provider, null);
  assert.deepEqual(caps.languages, []);
  assertIsoTimestamp(caps.updatedAt, 'capabilities.updatedAt');
}

// resolveActiveProvider reads the stored setting fresh on every resolution so
// an admin switch on one instance governs new calls on every instance
// immediately; getStoredProvider keeps its 30 s cache for other callers.
{
  invalidateProviderCache();
  const db = createFakeDb();
  const env = { GEMINI_API_KEY: 'k', PALABRA_API_KEY: 'p' };
  await saveStoredProvider(db, 'gemini');
  const initial = await resolveActiveProvider({ db, env });
  assert.equal(initial.provider, PROVIDERS[0]);
  assert.equal(initial.source, 'admin');

  await saveStoredProvider(db, 'palabra');
  const switched = await resolveActiveProvider({ db, env });
  assert.equal(switched.provider, PROVIDERS[1]);
  assert.equal(switched.source, 'admin');
  assert.equal(switched.storedProvider, 'palabra');

  // Cross-instance external write: getStoredProvider keeps serving its cache
  // while resolveActiveProvider reflects the Firestore change without any
  // explicit invalidation.
  assert.equal(await getStoredProvider(db, { fresh: true }), 'palabra');
  storedDoc(db).provider = 'gemini';
  assert.equal(
    await getStoredProvider(db),
    'palabra',
    'getStoredProvider cache semantics must stay unchanged'
  );
  const fresh = await resolveActiveProvider({ db, env });
  assert.equal(fresh.provider, PROVIDERS[0]);
  assert.equal(fresh.source, 'admin');
  assert.equal(fresh.storedProvider, 'gemini');
  assert.equal(await getStoredProvider(db, { fresh: true }), 'gemini');
  invalidateProviderCache();
  assert.equal(await getStoredProvider(db), 'gemini');
}

// Static guard: resolveActiveProvider always requests a fresh stored read.
{
  const indexSource = fs.readFileSync(
    new URL('../services/translation/index.js', import.meta.url),
    'utf8'
  );
  const resolveBlock = (
    indexSource.match(
      /export async function resolveActiveProvider\([\s\S]*?\r?\n\}\r?\n/
    ) || ['']
  )[0];
  assert.ok(resolveBlock, 'resolveActiveProvider must exist in index.js');
  assert.match(
    resolveBlock,
    /getStoredProvider\(db,\s*\{\s*fresh:\s*true\s*\}\)/,
    'resolveActiveProvider must read the stored provider fresh'
  );
}

// --- validateProviderSelection wrapper ---
assert.deepEqual(
  validateProviderSelection('palabra', { GEMINI_API_KEY: 'k' }),
  { ok: false, error: 'not_configured' }
);
{
  const valid = validateProviderSelection('palabra', { PALABRA_API_KEY: 'p' });
  assert.equal(valid.ok, true);
  assert.equal(valid.provider, PROVIDERS[1]);
}
assert.deepEqual(
  validateProviderSelection('nope', {
    GEMINI_API_KEY: 'k',
    PALABRA_API_KEY: 'p',
  }),
  { ok: false, error: 'invalid_provider' }
);

// --- describeProviders ---
{
  const described = describeProviders({
    env: { GEMINI_API_KEY: 'k', PALABRA_API_KEY: 'p', SONIOX_API_KEY: 's' },
  });
  assert.equal(described.length, 3);
  assert.deepEqual(described.map((provider) => provider.id), [
    'gemini',
    'palabra',
    'soniox',
  ]);
  for (const provider of described) {
    assert.equal(provider.configured, true);
    assert.equal(typeof provider.notes, 'string');
    assert.ok(provider.notes.length > 0);
    assert.equal(provider.totalCount, APP_LANGUAGE_CODES.length);
  }
  assert.equal(described[0].supportedCount, 72);
  assert.equal(described[1].supportedCount, 47);
  assert.equal(described[2].supportedCount, 58);
  assert.deepEqual(described[2].requiredEnv, ['SONIOX_API_KEY']);

  assert.deepEqual(
    describeProviders({ env: {} }).map((provider) => provider.configured),
    [false, false, false]
  );
  assert.deepEqual(
    describeProviders({ env: { GEMINI_API_KEY: 'k' } }).map(
      (provider) => provider.configured
    ),
    [true, false, false]
  );
  assert.deepEqual(
    describeProviders({ env: { SONIOX_API_KEY: 's' } }).map(
      (provider) => provider.configured
    ),
    [false, false, true]
  );
}

// --- Per-call provider pinning ---
assert.equal(PIN_TTL_MS, 2 * 60 * 60 * 1000);
assert.equal(MAX_CALL_PINS, 5000);
{
  _resetCallPinsForTests();
  const t0 = 1_000_000;
  assert.equal(pinCallProvider('   ', 'gemini', t0), null);
  assert.equal(pinCallProvider('c-blank-provider', '   ', t0), null);
  assert.equal(pinCallProvider('c1', 'gemini', t0), 'gemini');
  assert.equal(getCallProviderPin('c1', t0), 'gemini');
  assert.equal(pinCallProvider('c1', 'gemini', t0 + 1000), 'gemini');
  assert.equal(getCallProviderPin('c1', t0 + 1000), 'gemini');
  clearCallProviderPin('c1');
  assert.equal(getCallProviderPin('c1', t0 + 1000), null);
  clearCallProviderPin('missing');

  // Re-pinning keeps the first live provider, extends its TTL and returns the
  // effective (first) provider id.
  assert.equal(pinCallProvider('repin', 'gemini', t0), 'gemini');
  assert.equal(
    pinCallProvider('repin', 'palabra', t0 + PIN_TTL_MS / 2),
    'gemini',
    're-pin must return the existing first provider'
  );
  assert.equal(
    getCallProviderPin('repin', t0 + PIN_TTL_MS + 1),
    'gemini',
    're-pin must keep first provider and extend expiry'
  );

  // Concurrent first setups for one call that resolved different providers
  // must both converge on the first pinned provider.
  _resetCallPinsForTests();
  const raceResults = await Promise.all([
    (async () => {
      await Promise.resolve();
      return pinCallProvider('race-call', 'gemini', t0);
    })(),
    (async () => {
      await new Promise((resolve) => setImmediate(resolve));
      return pinCallProvider('race-call', 'palabra', t0);
    })(),
  ]);
  assert.deepEqual(raceResults, ['gemini', 'gemini']);
  assert.equal(
    getProvider(raceResults[1]).id,
    'gemini',
    'the second setup must use the first pinned provider'
  );
  assert.equal(getCallProviderPin('race-call', t0), 'gemini');

  // A successful get refreshes the TTL (sliding expiry on use).
  pinCallProvider('sliding', 'palabra', t0);
  assert.equal(
    getCallProviderPin('sliding', t0 + PIN_TTL_MS / 2),
    'palabra'
  );
  assert.equal(
    getCallProviderPin('sliding', t0 + PIN_TTL_MS + 1),
    'palabra',
    'successful get must extend expiry past original TTL'
  );
  assert.equal(
    getCallProviderPin('sliding', t0 + PIN_TTL_MS * 2 + 2),
    null,
    'pin must expire PIN_TTL_MS after last successful use'
  );

  // TTL boundaries are measured from the last successful use.
  pinCallProvider('ttl', 'palabra', t0);
  assert.equal(getCallProviderPin('ttl', t0 + PIN_TTL_MS - 1), 'palabra');
  assert.equal(
    getCallProviderPin('ttl', t0 + PIN_TTL_MS * 2 - 1),
    null,
    'expiry is now + PIN_TTL_MS from last use'
  );

  // Expired pins are evicted before any refresh attempt.
  pinCallProvider('expired-read', 'palabra', t0);
  assert.equal(
    getCallProviderPin('expired-read', t0 + PIN_TTL_MS),
    null
  );
  assert.equal(
    getCallProviderPin('expired-read', t0 + PIN_TTL_MS + 1),
    null,
    'expired pin must not be revived by a later read'
  );

  _resetCallPinsForTests();
  pinCallProvider('expired', 'gemini', t0);
  pinCallProvider('fresh', 'palabra', t0 + 1000);
  const sweepNow = t0 + PIN_TTL_MS;
  assert.equal(sweepCallProviderPins(sweepNow), 1);
  assert.equal(getCallProviderPin('expired', sweepNow), null);
  assert.equal(getCallProviderPin('fresh', sweepNow), 'palabra');

  _resetCallPinsForTests();
  for (let i = 0; i <= MAX_CALL_PINS; i += 1) {
    pinCallProvider(
      `call-${i}`,
      i % 2 === 0 ? 'gemini' : 'palabra',
      t0
    );
  }
  assert.equal(getCallProviderPin('call-0', t0), null);
  assert.equal(getCallProviderPin('call-1', t0), 'palabra');
  assert.equal(getCallProviderPin(`call-${MAX_CALL_PINS}`, t0), 'gemini');
  _resetCallPinsForTests();
  assert.equal(getCallProviderPin(`call-${MAX_CALL_PINS}`, t0), null);
}

console.log(
  `OK: provider runtime verified — ${PROVIDERS.length} providers, ` +
    `${expectedGeminiCodes.length} Gemini / 47 Palabra / 58 Soniox languages, ` +
    'setting cache, capabilities, validation and call pins.'
);
