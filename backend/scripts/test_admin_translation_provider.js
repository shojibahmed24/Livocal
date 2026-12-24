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
  {
    id: 'soniox',
    displayName: 'Soniox',
    configured: false,
    requiredEnv: ['SONIOX_API_KEY'],
    supportedCount: 58,
    totalCount: 76,
    notes: 'Soniox streaming notes.',
    limits: {},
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
assert.equal(
  (html.match(/<article class="provider/g) || []).length,
  3,
  'all three provider cards must render'
);
assert.match(
  html,
  /name="provider" value="soniox"[^>]*disabled/,
  'unconfigured Soniox radio should be disabled'
);
assert.doesNotMatch(
  html,
  /name="provider" value="soniox"[^>]*checked/,
  'unconfigured Soniox radio must not be checked'
);
assert.ok(html.includes('GEMINI_API_KEY'), 'gemini env name missing');
assert.ok(html.includes('PALABRA_API_KEY'), 'palabra env name missing');
assert.ok(html.includes('SONIOX_API_KEY'), 'soniox env name missing');
assert.ok(html.includes('Soniox'), 'soniox card missing');
assert.ok(html.includes('Configured'), 'configured status missing');
assert.ok(html.includes('Not configured'), 'not-configured status missing');
assert.ok(html.includes('72 / 76 app languages'), 'coverage summary missing');
assert.ok(html.includes('58 / 76 app languages'), 'soniox coverage summary missing');
assert.ok(html.includes('Gemini live translation notes.'), 'notes missing');
assert.ok(
  html.includes('Palabra streaming notes.'),
  'unconfigured provider notes missing'
);
assert.ok(
  html.includes('Soniox streaming notes.'),
  'Soniox notes missing'
);

// Soniox configured and active: its radio is enabled and checked.
const sonioxConfiguredHtml = renderAdminTranslationProvider({
  providers: providers.map((provider) =>
    provider.id === 'soniox' ? { ...provider, configured: true } : provider
  ),
  active: { id: 'soniox', displayName: 'Soniox' },
  activeSource: 'env',
  csrf: 'tok',
});
assert.match(
  sonioxConfiguredHtml,
  /name="provider" value="soniox"[^>]*checked/,
  'configured active Soniox radio should be checked'
);
assert.doesNotMatch(
  sonioxConfiguredHtml,
  /name="provider" value="soniox"[^>]*disabled/,
  'configured Soniox radio must not be disabled'
);
assert.match(
  sonioxConfiguredHtml,
  /<strong>Soniox<\/strong>/,
  'Soniox active provider summary missing'
);
assert.match(html, /10\s+concurrent/i, 'concurrent streams hint missing');
assert.ok(html.includes('value="reset"'), 'reset action input missing');
assert.ok(
  html.includes('Use environment default'),
  'reset form label missing'
);
assert.ok(html.includes('href="/admin"'), 'back to dashboard link missing');
assert.match(html, /Google Gemini/, 'active provider summary missing');
assert.ok(
  html.includes('Environment default'),
  'env source must render the human-readable label'
);
assert.doesNotMatch(
  html,
  /Source:[^<]*<span[^>]*>\s*env\s*<\/span>/,
  'raw env source code must not be rendered'
);
assert.ok(
  !html.includes('role="alert"'),
  'configured env default must not render an unavailable-override warning'
);

const adminSourceHtml = renderAdminTranslationProvider({
  providers,
  active: {
    provider: { id: 'gemini', displayName: 'Google Gemini' },
    source: 'admin',
    storedProvider: 'gemini',
  },
  activeSource: 'admin',
  csrf: 'tok',
});
assert.ok(adminSourceHtml.includes('Admin setting'), 'admin source label missing');
assert.ok(
  !adminSourceHtml.includes('Saved provider'),
  'configured admin choice must not warn about an unavailable override'
);

const fallbackSourceHtml = renderAdminTranslationProvider({
  providers,
  active: {
    provider: { id: 'gemini', displayName: 'Google Gemini' },
    source: 'fallback',
    storedProvider: null,
  },
  activeSource: 'fallback',
  csrf: 'tok',
});
assert.ok(
  fallbackSourceHtml.includes('Automatic fallback (environment provider unavailable)'),
  'automatic fallback source label missing'
);

const noneSourceHtml = renderAdminTranslationProvider({
  providers,
  active: { provider: null, source: 'none', storedProvider: null },
  activeSource: 'none',
  csrf: 'tok',
});
assert.ok(
  noneSourceHtml.includes('No provider configured'),
  'none source label missing'
);

const unknownSourceHtml = renderAdminTranslationProvider({
  providers,
  active: { provider: { id: 'gemini', displayName: 'Google Gemini' } },
  activeSource: 'custom<src>',
  csrf: 'tok',
});
assert.ok(
  unknownSourceHtml.includes('custom&lt;src&gt;'),
  'unknown source code must be shown escaped'
);
assert.ok(
  !unknownSourceHtml.includes('custom<src>'),
  'unknown source code must not be injected raw'
);

// Saved override whose provider is no longer configured: label + warning.
const unavailableStoredHtml = renderAdminTranslationProvider({
  providers,
  active: {
    provider: { id: 'gemini', displayName: 'Google Gemini' },
    source: 'env_fallback',
    storedProvider: 'palabra',
  },
  activeSource: 'env_fallback',
  csrf: 'tok',
});
assert.ok(
  unavailableStoredHtml.includes(
    'Environment fallback — saved choice unavailable'
  ),
  'env_fallback source label missing'
);
assert.ok(
  unavailableStoredHtml.includes('role="alert"'),
  'unavailable stored choice warning role missing'
);
assert.ok(
  unavailableStoredHtml.includes('Saved provider "palabra" is unavailable'),
  'unconfigured stored provider must be named in the warning'
);
assert.ok(
  unavailableStoredHtml.includes('using fallback provider "gemini"'),
  'active fallback provider must be named in the warning'
);
assert.match(
  unavailableStoredHtml,
  /Google Gemini/,
  'active fallback provider summary missing'
);
assert.doesNotMatch(
  unavailableStoredHtml,
  /Source:[^<]*<span[^>]*>\s*env_fallback\s*<\/span>/,
  'raw env_fallback source code must not be rendered'
);

// Unknown stored provider id from a stale/typo setting also surfaces.
const unknownStoredHtml = renderAdminTranslationProvider({
  providers,
  active: {
    provider: { id: 'gemini', displayName: 'Google Gemini' },
    source: 'env_fallback',
    storedProvider: 'ghost-provider',
  },
  activeSource: 'env_fallback',
  csrf: 'tok',
});
assert.ok(
  unknownStoredHtml.includes('Saved provider "ghost-provider" is unavailable'),
  'unknown stored provider must be named in the warning'
);
assert.ok(
  unknownStoredHtml.includes('using fallback provider "gemini"'),
  'fallback provider must be named for unknown stored provider'
);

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

const storedEscapingHtml = renderAdminTranslationProvider({
  providers,
  active: {
    provider: { id: 'gemini', displayName: 'Google Gemini' },
    source: 'env_fallback',
    storedProvider: '<script>alert(2)</script>',
  },
  activeSource: 'env_fallback',
  csrf: 'tok',
});
assert.ok(
  !storedEscapingHtml.includes('<script>'),
  'storedProvider in the unavailable warning must be escaped'
);
assert.ok(
  storedEscapingHtml.includes('&lt;script&gt;alert(2)&lt;/script&gt;'),
  'escaped storedProvider missing from the warning'
);

// Current probe state is shown in the active summary and escaped.
const probeHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'admin',
  csrf: 'tok',
  probe: { state: 'ready', provider: 'gemini' },
});
assert.ok(probeHtml.includes('Probe: ready'), 'ready probe state missing');
const disabledProbeHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
  probe: { state: 'disabled' },
});
assert.ok(
  disabledProbeHtml.includes('Probe: disabled'),
  'disabled probe state missing'
);
const runningProbeHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
  probe: { state: 'running', provider: 'gemini' },
});
assert.ok(
  runningProbeHtml.includes('Probe: running'),
  'running probe state missing'
);
const missingProbeHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
});
assert.ok(
  missingProbeHtml.includes('Probe: unknown'),
  'missing probe must render a fallback label'
);
const probeEscapingHtml = renderAdminTranslationProvider({
  providers,
  active: { id: 'gemini' },
  activeSource: 'env',
  csrf: 'tok',
  probe: { state: '<script>alert(3)</script>', provider: 'gemini' },
});
assert.ok(
  !probeEscapingHtml.includes('<script>'),
  'probe state must be escaped'
);
assert.ok(
  probeEscapingHtml.includes('Probe: &lt;script&gt;alert(3)&lt;/script&gt;'),
  'escaped probe state missing'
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
  'probe: getTranslationProbe()',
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

// Reset must delete the stored override and re-run the probe before redirect.
const resetBlock = (
  postBlock.match(
    /if \(String\(req\.body\?\.action \|\| ''\) === 'reset'\) \{[\s\S]*?\r?\n    \}/
  ) || ['']
)[0];
assert.ok(resetBlock, 'POST reset branch missing');
const resetDeleteIndex = resetBlock.indexOf(
  'await resetStoredProvider(firestoreDb)'
);
const resetProbeIndex = resetBlock.indexOf('void runTranslationProbe()');
const resetRedirectIndex = resetBlock.indexOf(
  "return res.redirect(303, '/admin/translation-provider?reset=1')"
);
assert.ok(resetDeleteIndex >= 0, 'reset branch must delete the stored setting');
assert.ok(
  resetProbeIndex > resetDeleteIndex,
  'reset branch must re-run the translation probe after deleting the setting'
);
assert.ok(
  resetRedirectIndex > resetProbeIndex,
  'reset branch must re-run the probe before redirecting'
);

// Health detail exposes the current translation probe state.
const healthDetailSource = fs.readFileSync(
  new URL('../services/health/detail.js', import.meta.url),
  'utf8'
);
const healthDetailBlock = (
  healthDetailSource.match(
    /async function buildHealthDetail\(\) \{[\s\S]*?\r?\n  \}/
  ) || ['']
)[0];
assert.ok(healthDetailBlock, 'buildHealthDetail function missing');
const translationDetailBlock = (
  healthDetailBlock.match(/translation: \{[\s\S]*?\r?\n      \},/) || ['']
)[0];
assert.ok(
  translationDetailBlock,
  'buildHealthDetail translation block missing'
);
assert.match(
  translationDetailBlock,
  /probe: getTranslationProbe\(\),/,
  'health detail translation block must include the probe'
);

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

// Admin Health tab: authenticated detail endpoint + admin.js wiring.
const adminApiRoutes = fs.readFileSync(
  new URL('../routes/admin_api.js', import.meta.url),
  'utf8'
);
assert.match(server, /registerAdminApiRoutes\(app,/);
const adminHealthBlock =
  (
    adminApiRoutes.match(
      /app\.get\(\s*'\/api\/admin\/health-detail',\s*authenticateAdmin,\s*async\s*\(req,\s*res\)\s*=>\s*\{([\s\S]*?)\r?\n\}\);/
    ) || []
  )[1] || '';
assert.ok(adminHealthBlock, 'GET /api/admin/health-detail route missing');
assert.match(
  adminHealthBlock,
  /await buildHealthDetail\(\)/,
  'admin health detail must reuse buildHealthDetail()'
);
assert.match(
  adminHealthBlock,
  /return res\.json\(await buildHealthDetail\(\)\)/,
  'admin health detail must return the detailed health object'
);
assert.match(
  adminHealthBlock,
  /res\.status\(503\)\.json\(\{ error: 'health_detail_failed' \}\)/,
  'admin health detail must return 503 health_detail_failed on errors'
);
assert.match(
  adminHealthBlock,
  /console\.error\(/,
  'admin health detail failure must be logged'
);
assert.doesNotMatch(
  adminHealthBlock,
  /RULES_DEPLOY_SECRET|x-deploy-key|safeEqualSecret/,
  'admin health detail must not require the ops deploy key'
);

const adminJs = fs.readFileSync(
  new URL('../public/admin/admin.js', import.meta.url),
  'utf8'
);
const loadHealthBlock =
  (
    adminJs.match(
      /window\.loadHealth = async function \(\) \{([\s\S]*?)\r?\n        \};/
    ) || []
  )[1] || '';
assert.ok(loadHealthBlock, 'window.loadHealth block missing in admin.js');
assert.match(
  loadHealthBlock,
  /fetch\(\s*['"]\/api\/admin\/health-detail['"]\s*,\s*\{[^}]*headers:\s*adminHeaders\(\)/,
  'loadHealth must fetch /api/admin/health-detail with adminHeaders()'
);
assert.doesNotMatch(
  loadHealthBlock,
  /fetch\(\s*['"]\/health['"]/,
  'loadHealth must not read the public /health payload'
);
assert.match(
  loadHealthBlock,
  /h\.translation/,
  'loadHealth must render the translation block from health detail'
);
assert.match(
  adminJs,
  /(?:const|let|var)\s+providerNames\s*=\s*\{[^}]*\bsoniox:\s*'Soniox'/,
  'Health tab provider labels must include Soniox'
);
assert.match(
  loadHealthBlock,
  /translation\.probe/,
  'loadHealth must render the translation probe from health detail'
);
assert.match(
  loadHealthBlock,
  /'Translation probe'/,
  'Health tab must render a Translation probe card'
);
assert.match(
  loadHealthBlock,
  /esc\(c\[1\]\)/,
  'Health tab cards (including probe state) must stay escaped'
);
assert.match(
  loadHealthBlock,
  /providers/,
  'loadHealth must render provider statuses from health detail'
);
assert.match(
  loadHealthBlock,
  /supportedCount/,
  'loadHealth must use the supportedCount field from health detail providers'
);
assert.match(
  loadHealthBlock,
  /h\.hasTurn/,
  'loadHealth must render TURN status from health detail'
);
assert.match(
  loadHealthBlock,
  /h\.appCheckEnforced/,
  'loadHealth must render App Check status from health detail'
);
assert.match(
  loadHealthBlock,
  /h\.email/,
  'loadHealth must render email status from health detail'
);
assert.match(
  loadHealthBlock,
  /h\.textModel/,
  'loadHealth must render textModel from health detail'
);
assert.match(
  loadHealthBlock,
  /h\.uptime/,
  'loadHealth must render uptime from health detail'
);
assert.match(
  loadHealthBlock,
  /esc\(err\.message\)/,
  'loadHealth failures must be rendered safely'
);
assert.doesNotMatch(
  adminJs,
  /h\.hasApiKey|h\.liveModel/,
  'admin.js must not reference removed health fields hasApiKey/liveModel'
);

console.log('Admin translation provider checks: PASS');
