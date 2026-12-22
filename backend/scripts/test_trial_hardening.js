import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ensureWalletWithTrial } from '../services/billing/trial.js';

function makeFakeFirestore() {
  const docs = new Map();
  function makeCollection(colPath) {
    return {
      doc(id) {
        const key = `${colPath}/${id}`;
        return {
          key,
          path: key,
          async get() {
            const data = docs.get(key);
            return { exists: data !== undefined, data: () => data };
          },
          collection(name) {
            return makeCollection(`${key}/${name}`);
          },
        };
      },
    };
  }
  const firestore = {
    docs,
    collection(name) {
      return makeCollection(name);
    },
    async runTransaction(fn) {
      const writes = [];
      const tx = {
        async get(r) {
          return r.get();
        },
        set(r, data) {
          writes.push(() => docs.set(r.key, data));
        },
        create(r, data) {
          if (docs.has(r.key)) throw new Error('ALREADY_EXISTS');
          writes.push(() => docs.set(r.key, data));
        },
      };
      const result = await fn(tx);
      for (const write of writes) write();
      return result;
    },
  };
  return firestore;
}

const firestore = makeFakeFirestore();
const base = {
  firestore,
  userId: 'u1',
  deviceId: 'device-aaaa-1111',
  verifiedPhone: '+8801711111111',
  phoneKey: 'phonehash-1',
  nowMs: Date.UTC(2026, 0, 1),
};
const first = await ensureWalletWithTrial(base);
assert.equal(first.created, true);
assert.equal(first.wallet.trialMinutes, 20);
assert.equal(first.wallet.trialActive, true);
assert.equal(firestore.docs.get('device_fingerprints/device-aaaa-1111').firstUid, 'u1');
assert.equal(firestore.docs.get('trial_phones/phonehash-1').uid, 'u1');

// Existing wallet: returned untouched, no extra trial.
const existing = await ensureWalletWithTrial({
  ...base,
  userId: 'u1',
});
assert.equal(existing.created, false);
assert.equal(existing.wallet.trialMinutes, 20);

// Same device, new phone/account: no trial and original fingerprint preserved.
const sameDevice = await ensureWalletWithTrial({
  ...base,
  userId: 'u2',
  verifiedPhone: '+8801722222222',
  phoneKey: 'phonehash-2',
});
assert.equal(sameDevice.created, true);
assert.equal(sameDevice.wallet.trialMinutes, 0);
assert.equal(sameDevice.wallet.trialActive, false);
assert.equal(
  firestore.docs.get('device_fingerprints/device-aaaa-1111').firstUid,
  'u1'
);

// New device, same verified phone: no trial.
const samePhone = await ensureWalletWithTrial({
  ...base,
  userId: 'u3',
  deviceId: 'device-bbbb-2222',
});
assert.equal(samePhone.wallet.trialMinutes, 0);
assert.equal(samePhone.wallet.trialActive, false);
assert.ok(firestore.docs.has('device_fingerprints/device-bbbb-2222'));

// Missing/invalid device or missing verified phone: fail closed, no trial.
for (const [deviceId, phoneKey] of [
  ['', 'phonehash-3'],
  ['short', 'phonehash-3'],
  ['bad/device/id', 'phonehash-3'],
  ['device-cccc-3333', ''],
]) {
  const res = await ensureWalletWithTrial({
    ...base,
    userId: `u_${deviceId || 'empty'}_${phoneKey || 'nophone'}`,
    deviceId,
    phoneKey,
    verifiedPhone: phoneKey ? '+8801733333333' : '',
  });
  assert.equal(res.wallet.trialMinutes, 0, `no trial for ${deviceId}/${phoneKey}`);
  assert.equal(res.wallet.trialActive, false);
}

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.ok(serverSource.includes('ensureWalletWithTrial'), 'route uses transactional trial helper');
assert.ok(
  /const walletInitLimiter = rateLimit\(/.test(serverSource),
  'wallet init is rate limited'
);
assert.ok(
  /app\.post\('\/api\/wallet\/init-or-get',\s*walletInitLimiter/.test(
    serverSource
  ),
  'wallet init route applies rate limiter'
);
assert.ok(
  !/fingerprintRef\.set\(\{[\s\S]{0,120}firstUid/.test(serverSource),
  'old non-transactional fingerprint write removed'
);

console.log('trial hardening checks passed');
