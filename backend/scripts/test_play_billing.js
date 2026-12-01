import assert from 'node:assert/strict';

process.env.PLAY_BILLING_ENABLED = 'true';
process.env.GOOGLE_PLAY_PACKAGE_NAME = 'com.livocal.app';
process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = JSON.stringify({
  type: 'service_account',
  client_email: 'test@example.com',
  private_key: 'fake',
});

const {
  PLAY_PRODUCTS,
  playProductFor,
  playBillingConfigured,
  purchaseDocId,
  verifyPlayProductPurchase,
  consumePlayProduct,
} = await import('../services/billing/play.js');
const { OFFICIAL_PACKS } = await import('../services/billing/packs.js');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

await test('maps only the three official products', async () => {
  assert.equal(playProductFor('livocal_minutes_60').minutes, 60);
  assert.equal(playProductFor('livocal_minutes_180').minutes, 180);
  assert.equal(playProductFor('livocal_minutes_500').minutes, 500);
  assert.equal(playProductFor('livocal_minutes_150'), null);
  assert.equal(Object.keys(PLAY_PRODUCTS).length, 3);
  for (const [productId, product] of Object.entries(PLAY_PRODUCTS)) {
    assert.equal(productId.startsWith('livocal_minutes_'), true);
    assert.equal(product.minutes, OFFICIAL_PACKS[product.packId].baseMinutes);
    assert.equal(product.priceUsdt, OFFICIAL_PACKS[product.packId].priceUsdt);
  }
});

await test('configured requires enabled plus parseable service account', async () => {
  assert.equal(playBillingConfigured(), true);
  process.env.PLAY_BILLING_ENABLED = 'false';
  assert.equal(playBillingConfigured(), false);
  process.env.PLAY_BILLING_ENABLED = 'true';
});

await test('configured rejects a non service-account JSON', async () => {
  const original = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = '{}';
  assert.equal(playBillingConfigured(), false);
  process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = original;
});

await test('purchase doc id is stable and token-specific', async () => {
  assert.equal(purchaseDocId('abc'), purchaseDocId('abc'));
  assert.notEqual(purchaseDocId('abc'), purchaseDocId('abcd'));
  assert.match(purchaseDocId('abc'), /^[a-f0-9]{64}$/);
});

const okFetch = (body, status = 200) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const access = async () => 'fake-token';

await test('valid purchase returns pack minutes', async () => {
  const result = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_180',
    purchaseToken: 'tok',
    fetchImpl: okFetch({ purchaseState: 0, consumptionState: 0, orderId: 'GPA.1' }),
    accessTokenProvider: access,
  });
  assert.deepEqual(result, {
    ok: true,
    packId: 'pro_180',
    minutes: 180,
    orderId: 'GPA.1',
  });
});

await test('pending and consumed purchases are rejected', async () => {
  const pending = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60',
    purchaseToken: 'tok',
    fetchImpl: okFetch({ purchaseState: 2, consumptionState: 0 }),
    accessTokenProvider: access,
  });
  assert.equal(pending.ok, false);
  assert.equal(pending.reason, 'not_purchased');
  const consumed = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60',
    purchaseToken: 'tok',
    fetchImpl: okFetch({ purchaseState: 0, consumptionState: 1 }),
    accessTokenProvider: access,
  });
  assert.equal(consumed.reason, 'already_consumed');
});

await test('unknown product and Google errors fail closed', async () => {
  const unknown = await verifyPlayProductPurchase({
    productId: 'nope',
    purchaseToken: 'tok',
    fetchImpl: okFetch({}),
    accessTokenProvider: access,
  });
  assert.equal(unknown.reason, 'unknown_product');
  const denied = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60',
    purchaseToken: 'tok',
    fetchImpl: okFetch({}, 401),
    accessTokenProvider: access,
  });
  assert.equal(denied.reason, 'google_401');
  const network = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60',
    purchaseToken: 'tok',
    fetchImpl: async () => {
      throw new Error('down');
    },
    accessTokenProvider: access,
  });
  assert.equal(network.reason, 'network_error');
  const mismatch = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60',
    purchaseToken: 'tok',
    fetchImpl: okFetch({
      purchaseState: 0,
      consumptionState: 0,
      productId: 'some_other_product',
    }),
    accessTokenProvider: access,
  });
  assert.equal(mismatch.reason, 'product_mismatch');
  const accountMismatch = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60',
    purchaseToken: 'tok',
    expectedAccountId: 'expected-account-hash',
    fetchImpl: okFetch({
      purchaseState: 0,
      consumptionState: 0,
      obfuscatedExternalAccountId: 'other-account-hash',
    }),
    accessTokenProvider: access,
  });
  assert.equal(accountMismatch.reason, 'account_mismatch');
});

await test('consume succeeds only on 2xx', async () => {
  assert.equal(
    await consumePlayProduct({
      productId: 'livocal_minutes_60',
      purchaseToken: 'tok',
      fetchImpl: okFetch({}, 204),
      accessTokenProvider: access,
    }),
    true
  );
  assert.equal(
    await consumePlayProduct({
      productId: 'livocal_minutes_60',
      purchaseToken: 'tok',
      fetchImpl: okFetch({}, 500),
      accessTokenProvider: access,
    }),
    false
  );
});

const { creditPlayPurchase } = await import('../services/billing/credit.js');

function fakeFirestore() {
  const store = new Map();
  const makeDoc = (path) => ({
    path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    collection: (name) => makeCollection(`${path}/${name}`),
  });
  const makeCollection = (path) => ({
    doc: (id) => makeDoc(`${path}/${id}`),
  });
  let transactionQueue = Promise.resolve();
  const makeTx = () => ({
    get: async (ref) => ref.get(),
    set: (ref, data, opts) => {
      const prev = opts?.merge ? store.get(ref.path) || {} : {};
      store.set(ref.path, { ...prev, ...data });
    },
    update: (ref, data) =>
      store.set(ref.path, { ...(store.get(ref.path) || {}), ...data }),
  });
  return {
    store,
    collection: (name) => makeCollection(name),
    // Serialize transactions so the concurrency test models Firestore's lock.
    runTransaction: (fn) => {
      const run = transactionQueue.then(() => fn(makeTx()));
      transactionQueue = run.catch(() => {});
      return run;
    },
  };
}

const tokenHash1 = purchaseDocId('token-1');

await test('credit adds minutes and writes the ledger once', async () => {
  const db = fakeFirestore();
  db.store.set('users/u1/wallet/current', {
    balanceMinutes: 5,
    totalMinutesPurchased: 5,
  });
  const first = await creditPlayPurchase({
    firestore: db,
    uid: 'u1',
    userPhone: '+8801712345678',
    productId: 'livocal_minutes_60',
    packId: 'starter_60',
    minutes: 60,
    orderId: 'GPA.1',
    purchaseTokenHash: tokenHash1,
    priceUsdt: 10,
    nowIso: '2026-11-30T00:00:00.000Z',
  });
  assert.equal(first.already, false);
  assert.equal(first.minutes, 60);
  assert.equal(first.balance, 65);
  assert.equal(db.store.get('users/u1/wallet/current').balanceMinutes, 65);
  assert.equal(db.store.get(`play_purchases/${tokenHash1}`).minutes, 60);
  assert.equal(
    db.store.get(`recharge_transactions/tx_play_${tokenHash1}`).paymentMethod,
    'Google_Play'
  );
  assert.equal(
    db.store.get(`recharge_transactions/tx_play_${tokenHash1}`).userPhone,
    '+8801712345678'
  );
});

await test('replaying the same token never credits twice', async () => {
  const db = fakeFirestore();
  db.store.set('users/u1/wallet/current', { balanceMinutes: 0 });
  await creditPlayPurchase({
    firestore: db,
    uid: 'u1',
    productId: 'livocal_minutes_60',
    packId: 'starter_60',
    minutes: 60,
    orderId: 'GPA.1',
    purchaseTokenHash: tokenHash1,
    priceUsdt: 10,
  });
  const replay = await creditPlayPurchase({
    firestore: db,
    uid: 'u2',
    productId: 'livocal_minutes_60',
    packId: 'starter_60',
    minutes: 60,
    orderId: 'GPA.1',
    purchaseTokenHash: tokenHash1,
    priceUsdt: 10,
  });
  assert.equal(replay.already, true);
  assert.equal(replay.ownerUid, 'u1');
  assert.equal(replay.balance, 60);
  assert.equal(db.store.get('users/u1/wallet/current').balanceMinutes, 60);
});

await test('a different token adds its own minutes', async () => {
  const db = fakeFirestore();
  db.store.set('users/u1/wallet/current', { balanceMinutes: 60 });
  const second = await creditPlayPurchase({
    firestore: db,
    uid: 'u1',
    productId: 'livocal_minutes_180',
    packId: 'pro_180',
    minutes: 180,
    orderId: 'GPA.2',
    purchaseTokenHash: purchaseDocId('token-2'),
    priceUsdt: 25,
  });
  assert.equal(second.already, false);
  assert.equal(second.balance, 240);
});

const { verifyPlayPurchase } = await import(
  '../services/billing/verify.js'
);

const routeVerifier = async () => ({
  ok: true,
  packId: 'starter_60',
  minutes: 60,
  orderId: 'GPA.route.1',
});

await test('route verifies, credits and consumes once per token', async () => {
  const db = fakeFirestore();
  let consumed = 0;
  const deps = {
    firestore: db,
    uid: 'u1',
    userPhone: '+8801712345678',
    productId: 'livocal_minutes_60',
    purchaseToken: 'route-token-1',
    verifyPurchase: routeVerifier,
    consumePurchase: async () => {
      consumed += 1;
      return true;
    },
  };
  const first = await verifyPlayPurchase(deps);
  assert.equal(first.status, 200);
  assert.equal(first.body.alreadyCredited, false);
  assert.equal(first.body.minutes, 60);
  const second = await verifyPlayPurchase(deps);
  assert.equal(second.status, 200);
  assert.equal(second.body.alreadyCredited, true);
  assert.equal(db.store.get('users/u1/wallet/current').balanceMinutes, 60);
  assert.equal(consumed, 2);
});

await test('concurrent route verifies credit a token only once', async () => {
  const db = fakeFirestore();
  let consumed = 0;
  const deps = {
    firestore: db,
    uid: 'u1',
    productId: 'livocal_minutes_60',
    purchaseToken: 'route-token-concurrent',
    verifyPurchase: routeVerifier,
    consumePurchase: async () => {
      consumed += 1;
      return true;
    },
  };
  const [a, b] = await Promise.all([
    verifyPlayPurchase(deps),
    verifyPlayPurchase(deps),
  ]);
  const credited = [a.body.alreadyCredited, b.body.alreadyCredited].filter(
    (value) => value === false
  ).length;
  assert.equal(credited, 1);
  assert.equal(db.store.get('users/u1/wallet/current').balanceMinutes, 60);
  assert.equal(consumed, 2);
});

await test('route rejects a token owned by another account', async () => {
  const db = fakeFirestore();
  db.store.set(`play_purchases/${purchaseDocId('owned-token')}`, {
    uid: 'u1',
    productId: 'livocal_minutes_60',
    minutes: 60,
    balanceAfter: 60,
  });
  let verified = false;
  const result = await verifyPlayPurchase({
    firestore: db,
    uid: 'u2',
    productId: 'livocal_minutes_60',
    purchaseToken: 'owned-token',
    verifyPurchase: async () => {
      verified = true;
      return { ok: false, reason: 'should_not_run' };
    },
    consumePurchase: async () => true,
  });
  assert.equal(result.status, 409);
  assert.equal(verified, false);
});

await test('route rejects an unknown product without calling Google', async () => {
  let verified = false;
  const result = await verifyPlayPurchase({
    firestore: fakeFirestore(),
    uid: 'u1',
    productId: 'nope',
    purchaseToken: 'x',
    verifyPurchase: async () => {
      verified = true;
      return { ok: false };
    },
  });
  assert.equal(result.status, 400);
  assert.equal(verified, false);
});

console.log(`\n${passed} checks passed`);
