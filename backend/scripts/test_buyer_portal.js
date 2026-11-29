import assert from 'node:assert/strict';

process.env.BUYER_SESSION_SECRET = 'test-buyer-session-secret-0123456789';
process.env.BUYER_PHONE_PEPPER = 'test-buyer-phone-pepper';

const {
  createBuyerSession,
  createPendingLogin,
  readPendingLogin,
  verifyBuyerSession,
  verifyCsrf,
} = await import('../services/buyer/session.js');
const {
  hashPhone,
  normalizeBuyerPhone,
  phoneLast4,
} = await import('../services/buyer/identity.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

test('buyer session verifies, rejects tamper and expiry', () => {
  const token = createBuyerSession('buyer_uid_1', 2);
  const session = verifyBuyerSession(token);
  assert.equal(session?.uid, 'buyer_uid_1');
  assert.equal(session?.version, 2);
  assert.equal(verifyBuyerSession(`${token}x`), null);
  const realNow = Date.now;
  Date.now = () => realNow() + 10 * 24 * 60 * 60 * 1000;
  try {
    assert.equal(verifyBuyerSession(token), null);
  } finally {
    Date.now = realNow;
  }
});

test('pending login round-trips phone and next safely', () => {
  const token = createPendingLogin('+8801712345678', '/buyer/bookings');
  const pending = readPendingLogin(token);
  assert.equal(pending?.phone, '+8801712345678');
  assert.equal(pending?.next, '/buyer/bookings');
  assert.equal(readPendingLogin(`${token}x`), null);
});

test('buyer CSRF double-submit', () => {
  const req = { headers: { cookie: 'livocal_buyer_csrf=abc123' } };
  assert.equal(verifyCsrf(req, 'abc123'), true);
  assert.equal(verifyCsrf(req, 'wrong'), false);
});

test('phone normalization and stable hash', () => {
  assert.equal(normalizeBuyerPhone('01712345678'), '+8801712345678');
  assert.equal(normalizeBuyerPhone('+14155552671'), '+14155552671');
  assert.equal(normalizeBuyerPhone('12345'), null);
  const a = hashPhone('+8801712345678');
  const b = hashPhone('+8801712345678');
  assert.equal(a, b);
  assert.notEqual(a, hashPhone('+8801712345679'));
  assert.equal(phoneLast4('+8801712345678'), '5678');
});

console.log(`\n${passed} buyer portal checks passed`);
