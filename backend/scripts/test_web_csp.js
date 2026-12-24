import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const server = read('../server.js');

const csp = read('../services/http/csp.js');
assert.match(csp, /function setAdminCsp\(res\)/);
assert.match(csp, /function setBuyerCsp\(res\)/);
assert.match(csp, /function setPublicCsp\(res\)/);
assert.match(server, /from '\.\/services\/http\/csp\.js'/);
assert.match(
  server,
  /req\.path === '\/admin'[\s\S]{0,160}setAdminCsp\(res\)/,
  'admin paths get strict CSP'
);
assert.match(
  server,
  /req\.path === '\/buyer'[\s\S]{0,160}setBuyerCsp\(res\)/,
  'buyer paths get strict CSP'
);
const publicSite = read('../routes/public_site.js');
const publicProfile = read('../routes/public_profile.js');
assert.match(server, /registerPublicSiteRoutes\(app,/);
assert.match(server, /registerPublicProfileRoutes\(app,/);
assert.match(
  publicSite,
  /app\.get\(\['\/privacy-policy', '\/privacy'\][\s\S]{0,400}setPublicCsp\(res\)/,
  'privacy page sets CSP'
);
for (const [route, source] of [
  ["'/cv/:slug'", publicProfile],
  ["'/app/:slug'", publicSite],
]) {
  const start = source.indexOf(`app.get(${route}`);
  assert.ok(start > 0, `${route} exists`);
  const block = source.slice(start, start + 900);
  assert.match(block, /setPublicCsp\(res\)/, `${route} sets CSP`);
}
assert.match(
  server,
  /res\.status\(404\);[\s\S]{0,200}setPublicCsp\(res\)/,
  '404 HTML boundary sets CSP'
);
assert.match(
  server,
  /res\.setHeader\('Cache-Control', 'no-store'\);\s*setPublicCsp\(res\);/,
  'error boundary sets CSP'
);

const adminIndex = read('../public/admin/index.html');
assert.doesNotMatch(
  adminIndex,
  /\son(?:click|change|input|submit|keydown)="/i,
  'admin index has no inline event handlers'
);
assert.doesNotMatch(adminIndex, /fonts\.googleapis|fonts\.gstatic/, 'admin uses self-hosted fonts only');
assert.doesNotMatch(adminIndex, /<script>(?!\s*<\/script>)/, 'admin index has no inline script');
assert.match(adminIndex, /<script src="admin\.js" defer><\/script>/);

const adminJs = read('../public/admin/admin.js');
assert.ok(adminJs.includes('SAFE_ADMIN_ACTIONS'), 'admin action dispatcher is allow-listed');
assert.ok(adminJs.includes('[data-action]'), 'admin action delegation exists');
assert.doesNotMatch(adminJs, /onclick="/, 'admin dynamic HTML avoids inline onclick');
assert.doesNotMatch(adminJs, /eval\(|new Function/, 'admin JS must not use eval/new Function');

const adminCss = read('../public/admin/admin.css');
assert.ok(adminCss.includes("url('/site/fonts/sora-latin.woff2')"), 'admin CSS uses self-hosted Sora');
assert.ok(adminCss.includes("url('/site/fonts/noto-bengali.woff2')"), 'admin CSS uses self-hosted Bengali');
assert.ok(adminJs.includes('if (/^[=+\\-@\\t\\r]/.test(s)) s = "\'" + s;'), 'admin CSV export neutralises formulas');

const waitlistRoute = server.slice(
  server.indexOf("app.get('/admin/waitlist'"),
  server.indexOf("app.get('/admin/waitlist'") + 600
);
assert.ok(
  waitlistRoute.includes('renderAdminWaitlistPage()'),
  'admin waitlist route renders externalized page module'
);
const waitlistPage = read('../pages/admin_waitlist.js');
assert.doesNotMatch(waitlistPage, /<script>/, 'admin waitlist has no inline script under strict CSP');
assert.ok(waitlistPage.includes('/admin/waitlist.js'), 'admin waitlist loads external script');
assert.ok(fs.existsSync(new URL('../public/admin/waitlist.js', import.meta.url)));
const waitlistJs = read('../public/admin/waitlist.js');
assert.ok(waitlistJs.includes('if (/^[=+\\-@\\t\\r]/.test(s)) s = "\'" + s;'), 'waitlist CSV neutralises formulas');

const messageRoute = publicProfile.slice(
  publicProfile.indexOf("app.get('/m/:slug'"),
  publicProfile.indexOf("app.get('/m/:slug'") + 1200
);
assert.ok(messageRoute.includes('setNonceCsp(res)'), 'message deep-link page sets nonce CSP');
assert.ok(
  messageRoute.includes('renderMessageLinkPage({ name, slug, esc, nonce })'),
  'message deep-link page renders from module'
);
const messagePage = read('../pages/message_link_page.js');
assert.match(
  messagePage,
  /<script nonce="\$\{esc\(nonce\)\}">/,
  'message page script is nonce-bound'
);

const adminSecurity = read('../pages/admin_security.js');
assert.doesNotMatch(adminSecurity, /onclick=/);
assert.doesNotMatch(adminSecurity, /<script>\s/, 'admin security script is external');
assert.ok(adminSecurity.includes('/admin/admin-pages.js'));

const adminPacks = read('../pages/admin_packs.js');
assert.doesNotMatch(adminPacks, /onsubmit=/);
assert.ok(adminPacks.includes('data-confirm='));
assert.ok(adminPacks.includes('/admin/admin-pages.js'));

const buyerPages = read('../pages/buyer_pages.js');
assert.doesNotMatch(buyerPages, /onchange=/, 'buyer language selector is event-delegated');
assert.doesNotMatch(buyerPages, /<script>\s/, 'buyer pages have no inline script');
assert.ok(buyerPages.includes('/buyer-assets/buyer.js'));
assert.ok(fs.existsSync(new URL('../public/buyer/buyer.js', import.meta.url)));

assert.doesNotMatch(server, /onclick="setLang/, 'privacy language toggle is externalized');
const legalDocs = read('../pages/legal_docs.js');
assert.ok(legalDocs.includes('/site/legal.js'), 'privacy page loads external language script');
assert.ok(!server.includes('function setLang(lang) {'), 'privacy inline lang script removed');

const profile = read('../pages/profile_page.js');
assert.doesNotMatch(profile, /onclick="window\.print\(\)"/, 'CV print uses data-print');
assert.ok(profile.includes('data-print'));
assert.ok(profile.includes('/site/print.js'));
assert.ok(fs.existsSync(new URL('../public/site/print.js', import.meta.url)));

const appPage = read('../pages/app_page.js');
assert.doesNotMatch(appPage, /\son(?:click|change|submit)=/i);
assert.ok(appPage.includes('/site/pwa-register.js'));

for (const file of [
  '../public/admin/admin.js',
  '../public/admin/admin-pages.js',
  '../public/admin/waitlist.js',
  '../public/buyer/buyer.js',
  '../public/site/legal.js',
  '../public/site/print.js',
  '../public/site/pwa-register.js',
  '../public/pwa/sw.js',
]) {
  assert.doesNotThrow(() => new Function(read(file)), `syntax check ${file}`);
  assert.ok(read(file).length > 0, file);
}

console.log('Web CSP and inline-handler cleanup checks: PASS');
