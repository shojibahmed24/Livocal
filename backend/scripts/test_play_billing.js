import assert from 'node:assert/strict';

process.env.PLAY_BILLING_ENABLED = 'true';
process.env.GOOGLE_PLAY_PACKAGE_NAME = 'com.livocal.app';
process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = JSON.stringify({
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
});

await test('configured requires enabled plus parseable service account', async () => {
  assert.equal(playBillingConfigured(), true);
  process.env.PLAY_BILLING_ENABLED = 'false';
  assert.equal(playBillingConfigured(), false);
  process.env.PLAY_BILLING_ENABLED = 'true';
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

console.log(`\n${passed} checks passed`);
