import assert from 'node:assert/strict';

process.env.ADMIN_SESSION_SECRET =
  'test-admin-session-secret-0123456789abcdef';
process.env.ADMIN_RECOVERY_PEPPER = 'test-recovery-pepper';

const {
  base32Encode,
  buildOtpAuthUri,
  generateTotpCode,
  verifyTotpCode,
} = await import('../services/admin/totp.js');
const {
  createAdminSession,
  verifyAdminSession,
  verifyCsrf,
} = await import('../services/admin/session.js');
const {
  consumeRecoveryCode,
  generateRecoveryCodes,
  recoveryStatus,
  storeRecoveryCodes,
} = await import('../services/admin/recovery.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// RFC 6238 SHA-1 test vectors (8 digits).
const rfcSecret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));
const vectors = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];
for (const [time, expected] of vectors) {
  test(`TOTP RFC vector ${time}`, () => {
    assert.equal(
      generateTotpCode(rfcSecret, { time: time * 1000, digits: 8 }),
      expected
    );
  });
}

test('TOTP current code verifies and wrong code fails', () => {
  const code = generateTotpCode(rfcSecret);
  assert.equal(verifyTotpCode(rfcSecret, code), true);
  assert.equal(verifyTotpCode(rfcSecret, '000000'), false);
});

test('otpauth URI contains secret and issuer', () => {
  const uri = buildOtpAuthUri({ secret: rfcSecret, issuer: 'Livocal' });
  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.match(uri, /secret=/);
  assert.match(uri, /issuer=Livocal/);
});

test('admin session verifies and rejects tampering/expiry', () => {
  const token = createAdminSession('admin');
  assert.equal(verifyAdminSession(token)?.uid, 'admin');
  assert.equal(verifyAdminSession(`${token}x`), null);

  const realNow = Date.now;
  Date.now = () => realNow() + 9 * 60 * 60 * 1000;
  try {
    assert.equal(verifyAdminSession(token), null);
  } finally {
    Date.now = realNow;
  }
});

test('CSRF double-submit compare', () => {
  const req = { headers: { cookie: 'livocal_admin_csrf=abc123' } };
  assert.equal(verifyCsrf(req, 'abc123'), true);
  assert.equal(verifyCsrf(req, 'nope'), false);
});

class FakeRef {
  constructor(fs, col, id) {
    this.fs = fs;
    this.key = `${col}/${id}`;
  }
  async get() {
    const data = this.fs.docs.get(this.key);
    return { exists: data !== undefined, data: () => data };
  }
  async set(data) {
    this.fs.docs.set(this.key, data);
  }
  async update(data) {
    this.fs.docs.set(this.key, { ...(this.fs.docs.get(this.key) || {}), ...data });
  }
}

class FakeFirestore {
  constructor() {
    this.docs = new Map();
  }
  collection(name) {
    return { doc: (id) => new FakeRef(this, name, id) };
  }
  async runTransaction(fn) {
    const tx = {
      get: (ref) => ref.get(),
      set: (ref, data) => ref.set(data),
      update: (ref, data) => ref.update(data),
      delete: (ref) => this.docs.delete(ref.key),
    };
    return fn(tx);
  }
}

const firestore = new FakeFirestore();
const codes = generateRecoveryCodes(3);
await storeRecoveryCodes(firestore, codes);
const before = await recoveryStatus(firestore);
assert.equal(before.remaining, 3);
const first = await consumeRecoveryCode(firestore, codes[0]);
const second = await consumeRecoveryCode(firestore, codes[0]);
const after = await recoveryStatus(firestore);
assert.equal(first, true);
assert.equal(second, false);
assert.equal(after.remaining, 2);
test('recovery codes are one-time and hashed', () => {
  // Assertions above; also verify the raw code is not stored.
  const doc = firestore.docs.get('admin_security/recovery');
  assert.equal(JSON.stringify(doc).includes(codes[0]), false);
});

console.log(`\n${passed} admin auth checks passed`);
