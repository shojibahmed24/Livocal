/**
 * Guards the admin Translation Provider page, setting routes and sidebar link.
 *
 * Run: node scripts/test_admin_translation_provider.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { renderAdminTranslationProvider } = await import(
  '../pages/admin_translation_provider.js'
);

const providers = [
  {
    id: 'gemini',
    displayName: 'Google Gemini',
    configured: true,
    requiredEnv: ['GEMINI_API_KEY'],
    supportedCount: 72,
    totalCount: 76,
    notes: 'Gemini live translation notes.',
    limits: {},
  },
  {
    id: 'palabra',
    displayName: 'Palabra.ai',
    configured: false,
    requiredEnv: ['PALABRA_API_KEY'],
    supportedCount: 47,
    totalCount: 76,
    notes: 'Palabra streaming notes.',
    limits: { concurrentStreams: 10 },
  },
];

const html = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
});

assert.ok(html.includes('Translation Provider'), 'page title missing');
assert.ok(
  html.includes('action="/admin/translation-provider"'),
  'setting form action missing'
);
assert.ok(html.includes('name="csrf" value="tok"'), 'csrf hidden input missing');
assert.match(
  html,
  /name="provider" value="gemini"[^>]*checked/,
  'configured active provider radio should be checked'
);
assert.doesNotMatch(
  html,
  /name="provider" value="gemini"[^>]*disabled/,
  'configured provider radio must not be disabled'
);
assert.match(
  html,
  /name="provider" value="palabra"[^>]*disabled/,
  'unconfigured provider radio should be disabled'
);
assert.doesNotMatch(
  html,
  /name="provider" value="palabra"[^>]*checked/,
  'unconfigured provider radio must not be checked'
);
assert.ok(html.includes('GEMINI_API_KEY'), 'gemini env name missing');
assert.ok(html.includes('PALABRA_API_KEY'), 'palabra env name missing');
assert.ok(html.includes('Configured'), 'configured status missing');
assert.ok(html.includes('Not configured'), 'not-configured status missing');
assert.ok(html.includes('72 / 76 app languages'), 'coverage summary missing');
assert.ok(html.includes('Gemini live translation notes.'), 'notes missing');
assert.ok(
  html.includes('Palabra streaming notes.'),
  'unconfigured provider notes missing'
);
assert.match(html, /10\s+concurrent/i, 'concurrent streams hint missing');
assert.ok(html.includes('value="reset"'), 'reset action input missing');
assert.ok(
  html.includes('Use environment default'),
  'reset form label missing'
);
assert.ok(html.includes('href="/admin"'), 'back to dashboard link missing');
assert.match(html, /Google Gemini/, 'active provider summary missing');
assert.match(html, /env/, 'active provider source missing');

const errorHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
  error: 'not_configured',
});
assert.match(errorHtml, /not configured/i, 'not_configured error banner missing');
assert.match(errorHtml, /role="alert"/, 'error banner role missing');

const invalidHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
  error: 'invalid_provider',
});
assert.match(
  invalidHtml,
  /invalid provider|not recognised/i,
  'invalid_provider error banner missing'
);

const failedHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
  error: 'save_failed',
});
assert.match(failedHtml, /could not save/i, 'save_failed error banner missing');

const savedHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'admin',
  csrf: 'tok',
  saved: true,
});
assert.ok(
  savedHtml.includes('Translation provider saved'),
  'saved banner missing'
);

const resetHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
  reset: true,
});
assert.ok(
  resetHtml.includes('Translation provider reset'),
  'reset banner missing'
);

const escapingHtml = renderAdminTranslationProvider({
  providers: [
    {
      ...providers[0],
      displayName: '<script>alert(1)</script>',
      notes: '"><img src=x onerror=alert(1)>',
    },
  ],
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
});
assert.ok(
  !escapingHtml.includes('<script>'),
  'displayName script tag must be escaped'
);
assert.ok(
  escapingHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'),
  'escaped displayName missing'
);
assert.ok(
  !escapingHtml.includes('<img src=x'),
  'notes markup must be escaped'
);

// Static route assertions on server.js.
const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const getBlock = (
  server.match(
    /app\.get\('\/admin\/translation-provider'[\s\S]*?\r?\n\}\);/
  ) || ['']
)[0];
assert.ok(getBlock, 'GET /admin/translation-provider route missing');
for (const needle of [
  'currentAdminSession',
  'loginCsrf',
  'renderAdminTranslationProvider',
  'resolveActiveProvider({ db: firestoreDb, fresh: true })',
]) {
  assert.ok(getBlock.includes(needle), `GET route missing: ${needle}`);
}

const postBlock = (
  server.match(
    /app\.post\(\s*'\/admin\/translation-provider'[\s\S]*?\r?\n  \}\r?\n\);/
  ) || ['']
)[0];
assert.ok(postBlock, 'POST /admin/translation-provider route missing');
for (const needle of [
  'verifyCsrf',
  'resetStoredProvider',
  'saveStoredProvider',
  'validateProviderSelection',
  "logAdminAuthEvent(req, 'translation_provider_update', 'success')",
  'runTranslationProbe()',
]) {
  assert.ok(postBlock.includes(needle), `POST route missing: ${needle}`);
}

// Sidebar link assertions.
const sidebar = fs.readFileSync(
  new URL('../public/admin/index.html', import.meta.url),
  'utf8'
);
assert.ok(
  sidebar.includes('href="/admin/translation-provider"'),
  'sidebar link missing'
);
assert.ok(sidebar.includes('Translation Provider'), 'sidebar label missing');
assert.ok(
  sidebar.indexOf('href="/admin/translation-provider"') >
    sidebar.indexOf('href="/admin/minute-packs"'),
  'translation provider link should follow minute packs'
);

console.log('Admin translation provider checks: PASS');
