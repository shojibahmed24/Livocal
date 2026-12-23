import assert from 'node:assert/strict';
import {
  ADMIN_LOGIN_MAX_FAILURES,
  ADMIN_LOGIN_WINDOW_MS,
  createAdminLoginGuard,
} from '../services/admin/login_guard.js';

assert.equal(ADMIN_LOGIN_WINDOW_MS, 15 * 60 * 1000);
assert.equal(ADMIN_LOGIN_MAX_FAILURES, 5);

let currentTime = 1_000_000;
const guard = createAdminLoginGuard({
  getClientIp: (req) => req.clientIp,
  now: () => currentTime,
});
const alice = { clientIp: '203.0.113.10' };
const bob = { clientIp: '203.0.113.11' };

assert.equal(guard.adminLoginBlocked(alice), false);
for (let i = 1; i <= 4; i++) {
  guard.recordAdminLoginFailure(alice);
  assert.equal(guard.adminLoginBlocked(alice), false);
}
guard.recordAdminLoginFailure(alice);
assert.equal(guard.adminLoginBlocked(alice), true);
assert.equal(guard.adminLoginBlocked(bob), false);

// Exactly on the window boundary the block still applies; just past it clears.
currentTime += ADMIN_LOGIN_WINDOW_MS;
assert.equal(guard.adminLoginBlocked(alice), true);
currentTime += 1;
assert.equal(guard.adminLoginBlocked(alice), false);

// A new failure starts a fresh window after the old one expires.
for (let i = 1; i <= 4; i++) guard.recordAdminLoginFailure(alice);
currentTime += ADMIN_LOGIN_WINDOW_MS + 1;
guard.recordAdminLoginFailure(alice);
assert.equal(guard.adminLoginBlocked(alice), false);
for (let i = 1; i <= 4; i++) guard.recordAdminLoginFailure(alice);
assert.equal(guard.adminLoginBlocked(alice), true);

// Successful login clears the counter immediately.
guard.clearAdminLoginFailures(alice);
assert.equal(guard.adminLoginBlocked(alice), false);
guard.recordAdminLoginFailure(alice);
assert.equal(guard.adminLoginBlocked(alice), false);

let customTime = 5000;
const custom = createAdminLoginGuard({
  getClientIp: (req) => req.clientIp,
  windowMs: 1000,
  maxFailures: 2,
  now: () => customTime,
});
const carol = { clientIp: '198.51.100.7' };
custom.recordAdminLoginFailure(carol);
custom.recordAdminLoginFailure(carol);
assert.equal(custom.adminLoginBlocked(carol), true);
customTime += 1001;
assert.equal(custom.adminLoginBlocked(carol), false);

console.log('admin login guard checks passed');
