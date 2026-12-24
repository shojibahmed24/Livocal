import assert from 'node:assert/strict';
import fs from 'node:fs';

const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const publicSite = fs.readFileSync(
  new URL('../routes/public_site.js', import.meta.url),
  'utf8'
);
const landing = fs.readFileSync(
  new URL('../public/site/landing.js', import.meta.url),
  'utf8'
);

assert.match(publicSite, /app\.get\('\/sw\.js'/);
assert.match(publicSite, /start_url:\s*start/);
assert.match(server, /registerPublicSiteRoutes\(app,/);
assert.match(landing, /navigator\.serviceWorker\.register\('\/sw\.js'\)/);

assert.match(
  publicSite,
  /const start = slug \? `\/app\/\$\{slug\}` : '\/'/,
  'manifest start URL points at the app hub'
);

const swPath = new URL('../public/pwa/sw.js', import.meta.url);
assert.ok(fs.existsSync(swPath), 'service worker file must exist');
const sw = fs.readFileSync(swPath, 'utf8');
assert.match(sw, /addEventListener\('fetch'/);
assert.match(sw, /addEventListener\('install'/);
assert.match(sw, /cache\.add\(url\)/);
assert.match(sw, /cache\.put\(request, copy\)/);
assert.match(sw, /NO_CACHE_PREFIXES/);
assert.ok(sw.includes("'/api/'") && sw.includes("'/admin'") && sw.includes("'/buyer'"));
assert.ok(sw.includes("'/i/'") && sw.includes("'/pr/'"), 'tokenised pages must never be cached');

const appPage = fs.readFileSync(new URL('../pages/app_page.js', import.meta.url), 'utf8');
assert.ok(appPage.includes('/site/pwa-register.js'), '/app/:slug registers the service worker');
assert.ok(appPage.includes('rel="manifest"'), '/app/:slug includes the manifest');
assert.ok(appPage.includes('const root = `/u/${encodeURIComponent(slug)}`'), 'app hub home link points at the public profile, not a 404');

console.log('PWA checks: PASS');
