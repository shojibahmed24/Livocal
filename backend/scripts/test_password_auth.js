import assert from 'node:assert/strict';
import {
  PASSWORD_MAX_ATTEMPTS,
  hashPassword,
  nextPasswordFailureState,
  passwordLockRemaining,
  validatePassword,
  verifyPassword,
} from '../services/password/index.js';

assert.equal(validatePassword('short1').ok, false);
assert.equal(validatePassword('allletters').ok, false);
assert.equal(validatePassword('12345678').ok, false);
assert.equal(validatePassword('GoodPass123').ok, true);
assert.equal(validatePassword('x'.repeat(200) + '1').ok, false);

const hash = await hashPassword('GoodPass123');
assert.match(hash, /^scrypt\$16384\$8\$1\$/);
assert.notEqual(hash, 'GoodPass123');
assert.equal(await verifyPassword('GoodPass123', hash), true);
assert.equal(await verifyPassword('WrongPass123', hash), false);
assert.equal(await verifyPassword('GoodPass123', 'not-a-hash'), false);
assert.equal(await verifyPassword('GoodPass123', null), false);

// A second hash of the same password must use a fresh salt.
const hash2 = await hashPassword('GoodPass123');
assert.notEqual(hash, hash2);
assert.equal(await verifyPassword('GoodPass123', hash2), true);

assert.equal(passwordLockRemaining({}), 0);
assert.equal(
  passwordLockRemaining({ lockedUntil: new Date(Date.now() + 60_000) }) > 0,
  true
);
assert.equal(
  passwordLockRemaining({ lockedUntil: new Date(Date.now() - 60_000) }),
  0
);

const below = nextPasswordFailureState(PASSWORD_MAX_ATTEMPTS - 1);
assert.equal(below.lockedUntil, null);
const atLimit = nextPasswordFailureState(PASSWORD_MAX_ATTEMPTS);
assert.ok(atLimit.lockedUntil instanceof Date);
assert.ok(atLimit.lockedUntil.getTime() > Date.now());

console.log('Password auth unit checks: PASS');
