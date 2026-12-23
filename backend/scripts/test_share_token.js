import assert from 'node:assert/strict';
import { shareToken } from '../services/http/share_token.js';

assert.equal(
  shareToken((bytes) => {
    assert.equal(bytes, 16);
    return Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  }),
  '00112233445566778899aabbccddeeff'
);
assert.match(shareToken(), /^[a-f0-9]{32}$/);
assert.notEqual(shareToken(), shareToken());
console.log('share token checks passed');
