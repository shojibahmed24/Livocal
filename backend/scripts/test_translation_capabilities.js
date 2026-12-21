/**
 * Guards the app-facing translation capability endpoint: provider language
 * snapshots for each configured provider and the authenticated route contract.
 *
 * Run: node scripts/test_translation_capabilities.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { getActiveCapabilities } from '../services/translation/index.js';

// Gemini (default when only its key is configured): 72 languages incl. Bengali.
{
  const caps = await getActiveCapabilities({ env: { GEMINI_API_KEY: 'k' } });
  assert.equal(caps.provider, 'gemini');
  assert.equal(caps.languages.length, 72);
  assert.ok(caps.languages.includes('bn'));
  assert.ok(caps.languages.includes('bn-IN'));
}

// Palabra selected explicitly: 47 languages and no Bengali variants.
{
  const caps = await getActiveCapabilities({
    env: {
      GEMINI_API_KEY: 'k',
      PALABRA_API_KEY: 'p',
      TRANSLATION_PROVIDER: 'palabra',
    },
  });
  assert.equal(caps.provider, 'palabra');
  assert.equal(caps.languages.length, 47);
  assert.equal(caps.languages.includes('bn'), false);
  assert.equal(caps.languages.includes('bn-IN'), false);
}

// Soniox selected explicitly: 58 languages incl. Bengali variants, no zh-TW.
{
  const caps = await getActiveCapabilities({
    env: {
      GEMINI_API_KEY: 'k',
      PALABRA_API_KEY: 'p',
      SONIOX_API_KEY: 's',
      TRANSLATION_PROVIDER: 'soniox',
    },
  });
  assert.equal(caps.provider, 'soniox');
  assert.equal(caps.languages.length, 58);
  assert.ok(caps.languages.includes('bn'));
  assert.ok(caps.languages.includes('bn-IN'));
  assert.ok(caps.languages.includes('en-GB'));
  assert.equal(caps.languages.includes('zh-TW'), false);
  assert.equal(caps.languages.includes('pa'), false);
  assert.equal(caps.languages.includes('ne'), false);
}

// No provider configured: translation unavailable with an empty language list.
{
  const caps = await getActiveCapabilities({ env: {} });
  assert.equal(caps.provider, null);
  assert.deepEqual(caps.languages, []);
}

// Response payload shape: exactly provider, languages and updatedAt.
{
  const caps = await getActiveCapabilities({ env: { GEMINI_API_KEY: 'k' } });
  assert.deepEqual(Object.keys(caps).sort(), [
    'languages',
    'provider',
    'updatedAt',
  ]);
  assert.equal(typeof caps.updatedAt, 'string');
}

// The authenticated route must expose the capability snapshot without caching
// (including error responses), be App Check protected, and never leak provider
// secret env names.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const appCheckMatch = serverSource.match(
  /const APP_CHECK_PROTECTED_PATHS = new Set\(\[([\s\S]*?)\]\);/
);
assert.ok(appCheckMatch, 'APP_CHECK_PROTECTED_PATHS must be defined');
assert.ok(
  appCheckMatch[1].includes("'/api/translation/capabilities'"),
  'capabilities route must be App Check protected'
);
const routeMatch = serverSource.match(
  /app\.get\(\s*'\/api\/translation\/capabilities'/
);
assert.ok(routeMatch, 'capabilities route must be registered');
const routeTail = serverSource.slice(routeMatch.index);
const routeClose = routeTail.match(/\r?\n\}\);/);
assert.ok(routeClose, 'capabilities route must close cleanly');
const routeBlock = routeTail.slice(0, routeClose.index + routeClose[0].length);
for (const token of [
  'apiLimiter',
  'authenticateRequest',
  "res.setHeader('Cache-Control', 'no-store')",
  'getActiveCapabilities',
  'success: true',
]) {
  assert.ok(
    routeBlock.includes(token),
    `capabilities route must contain ${token}`
  );
}
const noStoreIndex = routeBlock.indexOf(
  "res.setHeader('Cache-Control', 'no-store')"
);
const tryIndex = routeBlock.indexOf('try {');
const awaitIndex = routeBlock.indexOf('await getActiveCapabilities');
assert.ok(tryIndex >= 0, 'capabilities route must have a try block');
assert.ok(
  awaitIndex >= 0,
  'capabilities route must await getActiveCapabilities'
);
assert.ok(
  noStoreIndex >= 0 && noStoreIndex < tryIndex && noStoreIndex < awaitIndex,
  'Cache-Control no-store must be set before try/await'
);
assert.ok(
  routeBlock.includes('status(503)') &&
    routeBlock.includes('capabilities_unavailable'),
  'capabilities route must return the 503 capabilities_unavailable contract'
);
for (const secret of ['GEMINI_API_KEY', 'PALABRA_API_KEY', 'SONIOX_API_KEY']) {
  assert.equal(
    routeBlock.includes(secret),
    false,
    `capabilities route must not expose ${secret}`
  );
}

console.log(
  'OK: translation capability route exposes active provider languages safely.'
);
