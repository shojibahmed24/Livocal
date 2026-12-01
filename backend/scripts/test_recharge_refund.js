import assert from 'node:assert/strict';
import { reverseRecharge, ReverseError } from '../services/billing/reverse.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

function fakeFirestore() {
  const store = new Map();
  let auto = 0;
  const makeDoc = (path) => ({
    path,
    get: async () => ({
      exists: store.has(path),
      data: () => store.get(path),
    }),
    collection: (name) => makeCollection(`${path}/${name}`),
  });
  const makeCollection = (path) => ({
    doc: (id) => makeDoc(`${path}/${id}`),
    add: async (data) => {
      auto += 1;
      store.set(`${path}/auto_${auto}`, data);
      return { id: `auto_${auto}` };
    },
  });
  const makeTx = () => ({
    get: (ref) => ref.get(),
    set: (ref, data, options) => {
      if (options?.merge) {
        store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
      } else {
        store.set(ref.path, data);
      }
    },
  });
  return {
    store,
    collection: (name) => makeCollection(name),
    runTransaction: (fn) => fn(makeTx()),
  };
}

const now = Date.parse('2026-12-01T12:00:00Z');

await test('reverses a full paid recharge', async () => {
  const db = fakeFirestore();
  db.store.set('recharge_transactions/rc1', {
    userId: 'u1',
    minutesAdded: 20,
    status: 'completed',
  });
  db.store.set('users/u1/wallet/current', {
    balanceMinutes: 50,
    totalMinutesPurchased: 50,
  });

  const result = await reverseRecharge({
    firestore: db,
    rechargeId: 'rc1',
    reason: 'Duplicate credit',
    admin: 'admin',
    now,
  });

  assert.equal(result.minutes, 20);
  assert.equal(result.newBalance, 30);
  const wallet = db.store.get('users/u1/wallet/current');
  assert.equal(wallet.balanceMinutes, 30);
  assert.equal(wallet.totalMinutesPurchased, 30);
  assert.equal(db.store.get('recharge_transactions/rc1').status, 'refunded');
  assert.equal(db.store.get('recharge_refunds/rc1').minutes, 20);
  const audit = [...db.store.entries()].find(([path]) => path.startsWith('admin_audit/'));
  assert.equal(audit[1].action, 'reverse_recharge');
});

await test('rejects a second reversal', async () => {
  const db = fakeFirestore();
  db.store.set('recharge_transactions/rc1', {
    userId: 'u1',
    minutesAdded: 20,
    status: 'completed',
  });
  db.store.set('users/u1/wallet/current', { balanceMinutes: 50 });
  await reverseRecharge({
    firestore: db,
    rechargeId: 'rc1',
    reason: 'Duplicate credit',
    now,
  });
  await assert.rejects(
    () =>
      reverseRecharge({
        firestore: db,
        rechargeId: 'rc1',
        reason: 'Duplicate credit again',
        now,
      }),
    (err) => err instanceof ReverseError && err.code === 'already_reversed'
  );
});

await test('blocks when the wallet has spent the minutes', async () => {
  const db = fakeFirestore();
  db.store.set('recharge_transactions/rc2', {
    userId: 'u2',
    minutesAdded: 20,
    status: 'completed',
  });
  db.store.set('users/u2/wallet/current', { balanceMinutes: 5 });
  await assert.rejects(
    () =>
      reverseRecharge({
        firestore: db,
        rechargeId: 'rc2',
        reason: 'Chargeback',
        now,
      }),
    (err) =>
      err instanceof ReverseError &&
      err.code === 'insufficient_balance' &&
      err.extra.balanceMinutes === 5
  );
});

await test('never reverses a zero-minute trial grant', async () => {
  const db = fakeFirestore();
  db.store.set('recharge_transactions/rc3', {
    userId: 'u3',
    minutesAdded: 0,
    status: 'completed',
    packId: 'admin_trial',
  });
  await assert.rejects(
    () =>
      reverseRecharge({
        firestore: db,
        rechargeId: 'rc3',
        reason: 'Remove trial',
        now,
      }),
    (err) => err instanceof ReverseError && err.code === 'not_paid'
  );
});

await test('requires a real reason', async () => {
  const db = fakeFirestore();
  await assert.rejects(
    () =>
      reverseRecharge({
        firestore: db,
        rechargeId: 'rc4',
        reason: 'x',
        now,
      }),
    (err) => err instanceof ReverseError && err.code === 'invalid_reason'
  );
});

await test('reports a missing recharge', async () => {
  const db = fakeFirestore();
  await assert.rejects(
    () =>
      reverseRecharge({
        firestore: db,
        rechargeId: 'missing',
        reason: 'Chargeback',
        now,
      }),
    (err) => err instanceof ReverseError && err.code === 'not_found'
  );
});

console.log(`\n${passed} refund checks passed`);
