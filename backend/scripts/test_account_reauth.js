import assert from 'node:assert/strict';
import fs from 'node:fs';
import { verifyAccountReauth, verifyAuthFreshness } from '../services/password/reauth.js';

const base = {
  uid: 'uid-1',
  twoFactorEnabled: false,
  verifyPasswordFn: async (value, hash) => value === 'GoodPass123' && !!hash,
  verifySecondFactorFn: async (_uid, code) => code === '123456',
};

// Password accounts accept the current password.
let result = await verifyAccountReauth({
  ...base,
  passwordData: { passwordHash: 'scrypt$hash' },
  currentPassword: 'GoodPass123',
  totpCode: '',
});
assert.equal(result.ok, true);

// Wrong password is rejected.
result = await verifyAccountReauth({
  ...base,
  passwordData: { passwordHash: 'scrypt$hash' },
  currentPassword: 'wrong',
  totpCode: '',
});
assert.equal(result.ok, false);
assert.equal(result.status, 401);
assert.equal(result.error, 'INVALID_REAUTH');

// A 2FA code is an acceptable second factor even when a password exists.
result = await verifyAccountReauth({
  ...base,
  twoFactorEnabled: true,
  passwordData: { passwordHash: 'scrypt$hash' },
  currentPassword: 'wrong',
  totpCode: '123456',
});
assert.equal(result.ok, true);

// 2FA-only accounts must present a TOTP code.
result = await verifyAccountReauth({
  ...base,
  twoFactorEnabled: true,
  passwordData: null,
  currentPassword: '',
  totpCode: '000000',
});
assert.equal(result.ok, false);
assert.equal(result.error, 'REAUTH_REQUIRED');

// Legacy OTP-only accounts must set a password before high-risk actions.
result = await verifyAccountReauth({
  ...base,
  twoFactorEnabled: false,
  passwordData: null,
  currentPassword: '',
  totpCode: '',
});
assert.equal(result.ok, false);
assert.equal(result.status, 403);
assert.equal(result.error, 'SET_PASSWORD_REQUIRED');

// High-risk account actions require a recent auth_time and reject missing/stale tokens.
const nowSec = Math.floor(Date.now() / 1000);
assert.equal(verifyAuthFreshness({ auth_time: nowSec }).ok, true);
assert.equal(verifyAuthFreshness({ auth_time: nowSec - 60 * 60 }).ok, false);
assert.equal(verifyAuthFreshness({ auth_time: nowSec - 60 * 60 }).error, 'REAUTH_REQUIRED');
assert.equal(verifyAuthFreshness({}).ok, false);
assert.equal(verifyAuthFreshness({ auth_time: nowSec + 600 }).ok, false);

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
for (const route of [
  "'/api/account/change-number'",
  "'/api/account/delete'",
  "'/api/account/2fa/setup'",
  "'/api/account/2fa/enable'",
  "'/api/auth/password/set'",
]) {
  const start = serverSource.lastIndexOf(route);
  assert.ok(start > 0, `${route} must exist`);
  const body = serverSource.slice(start, start + 2600);
  if (route.includes('change-number') || route.includes('delete')) {
    assert.match(body, /requireAccountReauth/);
  } else {
    assert.match(body, /requireFreshAuth/);
  }
}
assert.ok(
  serverSource.includes('revokeRefreshTokens(uid)'),
  'sensitive credential changes revoke refresh tokens'
);

console.log('Account re-authentication checks: PASS');
