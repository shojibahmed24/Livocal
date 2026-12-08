import assert from 'node:assert/strict';

process.env.PHONE_INDEX_SECRET = 'test-phone-index-secret';

const { phoneIndexKey, phoneIndexEnabled } = await import(
  '../services/phone_index.js'
);

assert.equal(phoneIndexEnabled(), true);
const a = phoneIndexKey('+8801764277289');
const b = phoneIndexKey('8801764277289');
const c = phoneIndexKey('+8801711111111');
assert.ok(a.length === 64, 'HMAC-SHA256 hex key expected');
assert.equal(a, b, 'country prefix punctuation must not change the key');
assert.notEqual(a, c, 'different numbers must not collide');
assert.equal(phoneIndexKey(''), '', 'empty input has no key');
console.log('phone index checks passed');
