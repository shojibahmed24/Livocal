import assert from 'node:assert/strict';
import {
  setAdminCsp,
  setBuyerCsp,
  setNonceCsp,
  setPublicCsp,
} from '../services/http/csp.js';

function headerFor(fn, locals = {}) {
  const headers = {};
  const res = {
    locals,
    setHeader(name, value) {
      headers[name] = value;
    },
  };
  fn(res);
  return headers['Content-Security-Policy'];
}

const publicCsp = headerFor(setPublicCsp);
assert.match(publicCsp, /default-src 'self'/);
assert.match(publicCsp, /style-src 'self' 'unsafe-inline'/);
assert.match(publicCsp, /script-src 'self'(;|$)/);
assert.match(publicCsp, /frame-ancestors 'self'/);
assert.doesNotMatch(publicCsp, /nonce-/);

const adminCsp = headerFor(setAdminCsp);
assert.match(adminCsp, /frame-ancestors 'none'/);
assert.match(adminCsp, /script-src 'self'(;|$)/);
assert.doesNotMatch(adminCsp, /unsafe-eval|nonce-/);

const buyerCsp = headerFor(setBuyerCsp);
assert.match(buyerCsp, /style-src 'self'(;|$)/);
assert.match(buyerCsp, /frame-ancestors 'self'/);
assert.doesNotMatch(buyerCsp, /unsafe-inline|nonce-/);

const nonceCsp = headerFor(setNonceCsp, {
  cspNonce: 'abc123',
});
assert.match(nonceCsp, /script-src 'self' 'nonce-abc123'/);
assert.match(nonceCsp, /connect-src 'self' ws: wss:/);

console.log('CSP helper checks passed');
