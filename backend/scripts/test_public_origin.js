import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPublicOrigin } from '../services/http/public_origin.js';

const source = fs.readFileSync(
  new URL('../services/http/public_origin.js', import.meta.url),
  'utf8'
);
const start = source.indexOf('function publicOrigin');
assert.ok(start > 0);
const body = source.slice(start, start + 500);
assert.doesNotMatch(body, /req\.get\('host'\)/);
assert.doesNotMatch(body, /return 'https:\/\/' \+ host/);
assert.match(body, /CANONICAL_ORIGIN|canonicalOrigin/);

const origin = createPublicOrigin({
  canonicalOrigin: 'https://livocal.app',
  getConfiguredOrigin: () => ' https://public.example/ ',
});
assert.equal(origin({ headers: { host: 'evil.example' } }), 'https://public.example');
const fallback = createPublicOrigin({
  canonicalOrigin: 'https://livocal.app',
  getConfiguredOrigin: () => '',
});
assert.equal(fallback({ headers: { host: 'render.example' } }), 'https://livocal.app');
const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(server, /createPublicOrigin\(\{ canonicalOrigin: CANONICAL_ORIGIN \}\)/);

console.log('Public origin checks: PASS');
