import assert from 'node:assert/strict';
import fs from 'node:fs';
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

// A stolen Firebase token must not be able to overwrite an existing password.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);

// Password login must not reveal whether a phone is registered / has a password.
const loginRoute = serverSource.lastIndexOf("'/api/auth/password/login'");
assert.ok(loginRoute > 0);
const loginBody = serverSource.slice(loginRoute, loginRoute + 3500);
assert.doesNotMatch(loginBody, /NO_PASSWORD/);
assert.match(loginBody, /INVALID_CREDENTIALS/);

assert.match(serverSource, /PASSWORD_RESETS_COLLECTION/);
assert.match(serverSource, /RESET_REQUIRED/);
assert.match(serverSource, /INVALID_RESET_TOKEN/);
assert.match(serverSource, /resetToken/);

console.log('Password auth unit checks: PASS');
