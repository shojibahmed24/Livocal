import assert from 'node:assert/strict';
import {
  validateBinancePayId,
  validateBscAddress,
  validateTronAddress,
} from '../services/crypto/addresses.js';
import {
  safeCompareSecrets,
  safeEqualSecret,
} from '../services/security/secrets.js';
import { normalizeUsername } from '../services/profiles/username.js';
import { jsonSafe } from '../services/http/json_safe.js';

assert.equal(validateTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), true);
assert.equal(validateTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6x'), false);
assert.equal(validateTronAddress('0x55d398326f99059fF775485246999027B3197955'), false);
assert.equal(validateTronAddress(''), false);

assert.equal(validateBscAddress('0x55d398326f99059fF775485246999027B3197955'), true);
assert.equal(validateBscAddress(' 0x55d398326f99059fF775485246999027B3197955 '), true);
assert.equal(validateBscAddress('55d398326f99059fF775485246999027B3197955'), false);
assert.equal(validateBscAddress(null), false);

assert.equal(validateBinancePayId('12345678'), true);
assert.equal(validateBinancePayId('123456789012'), true);
assert.equal(validateBinancePayId('user@example.com'), true);
assert.equal(validateBinancePayId('1234567'), false);
assert.equal(validateBinancePayId('not an email@'), false);
assert.equal(validateBinancePayId(''), false);

assert.equal(safeEqualSecret('a-secret', 'a-secret'), true);
assert.equal(safeEqualSecret('a-secret', 'b-secret'), false);
assert.equal(safeEqualSecret('', ''), false);
assert.equal(safeEqualSecret(undefined, 'x'), false);
assert.equal(safeCompareSecrets('abc', 'abc'), true);
assert.equal(safeCompareSecrets('abc', 'abd'), false);
assert.equal(safeCompareSecrets('abc', null), false);

assert.equal(normalizeUsername('  Alice-01 '), 'alice-01');
assert.equal(normalizeUsername('admin'), null);
assert.equal(normalizeUsername('ab'), null);
assert.equal(normalizeUsername('bad_name'), null);
assert.equal(normalizeUsername('-alice'), null);

assert.deepEqual(jsonSafe(null), null);
assert.deepEqual(jsonSafe({ a: 1, b: 'x' }), { a: 1, b: 'x' });
assert.deepEqual(jsonSafe([1, { a: 'b' }]), [1, { a: 'b' }]);
assert.equal(
  jsonSafe({ at: { toDate: () => new Date('2026-01-02T03:04:05Z') } }).at,
  '2026-01-02T03:04:05.000Z'
);
assert.deepEqual(
  jsonSafe({ a: { b: { c: { d: { e: { f: { g: { h: { i: { j: 1 } } } } } } } } } }).a.b.c.d.e.f.g.h.i,
  null,
  'depth is capped'
);

console.log('server helper checks passed');
