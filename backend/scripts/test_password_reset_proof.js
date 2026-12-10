import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  PASSWORD_RESETS_COLLECTION,
  issuePasswordResetProof,
} from '../services/password/reset.js';

// The proof is a 32-byte random token, stored server-only with a 10-minute
// expiry and a one-time `used` flag.
const writes = [];
const fakeFirestore = {
  collection(name) {
    assert.equal(name, PASSWORD_RESETS_COLLECTION);
    return {
      doc(id) {
        return {
          async set(value) {
            writes.push({ id, value });
          },
        };
      },
    };
  },
};

const now = Date.parse('2026-12-11T12:00:00.000Z');
const token = await issuePasswordResetProof({
  firestore: fakeFirestore,
  uid: 'uid-123',
  now,
});

assert.match(token, /^[a-f0-9]{64}$/);
assert.equal(writes.length, 1);
assert.equal(writes[0].id, token);
assert.equal(writes[0].value.uid, 'uid-123');
assert.equal(writes[0].value.used, false);
assert.equal(
  new Date(writes[0].value.expiresAt).getTime(),
  now + 10 * 60 * 1000
);

// The 2FA login step must return the same one-time proof, otherwise a user
// with TOTP enabled can never reset a forgotten password.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const twoFactorStart = serverSource.indexOf(
  "app.post('/api/auth/2fa/verify'"
);
assert.ok(twoFactorStart > 0, '2FA verify route must exist');
const twoFactorBody = serverSource.slice(twoFactorStart, twoFactorStart + 3000);
assert.match(twoFactorBody, /issuePasswordResetProof/);
assert.match(twoFactorBody, /resetToken/);

// Both OTP and 2FA paths must use the same helper, not duplicate token logic.
const otpStart = serverSource.indexOf(
  "app.post('/api/auth/otp/verify'"
);
assert.ok(otpStart > 0, 'OTP verify route must exist');
const otpBody = serverSource.slice(otpStart, otpStart + 4500);
assert.match(otpBody, /issuePasswordResetProof/);

console.log('Password reset proof checks: PASS');
