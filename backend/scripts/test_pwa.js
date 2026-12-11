import assert from 'node:assert/strict';
import fs from 'node:fs';

const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const landing = fs.readFileSync(
  new URL('../public/site/landing.js', import.meta.url),
  'utf8'
);

assert.match(server, /app\.get\('\/sw\.js'/);
assert.match(server, /start_url:\s*start/);
assert.match(server, /const start = slug \? `\/app\/\$\{slug\}` : '\/'/);
assert.match(landing, /navigator\.serviceWorker\.register\('\/sw\.js'\)/);

const swPath = new URL('../public/pwa/sw.js', import.meta.url);
assert.ok(fs.existsSync(swPath), 'service worker file must exist');
const sw = fs.readFileSync(swPath, 'utf8');
assert.match(sw, /addEventListener\('fetch'/);
assert.match(sw, /addEventListener\('install'/);

console.log('PWA checks: PASS');
