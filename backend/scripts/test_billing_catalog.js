import assert from 'node:assert/strict';
import {
  MINUTE_PACKS_DOC,
  createBillingCatalog,
} from '../services/billing/catalog.js';
import { normalizePacks } from '../services/billing/packs.js';

let reads = 0;
let failReads = false;
let docs = {
  [MINUTE_PACKS_DOC]: {
    packs: { starter_60: { baseMinutes: 90 } },
  },
  deposit_gateways: {
    bkashNumber: '  01711111111  ',
    nagadNumber: '',
    cryptoUsdtTrc20: '  TTRC20  ',
  },
};
const firestore = {
  collection(name) {
    assert.equal(name, 'system_config');
    return {
      doc(id) {
        return {
          async get() {
            reads += 1;
            if (failReads) throw new Error('read failed');
            const data = docs[id];
            return {
              exists: data !== undefined,
              data: () => ({ ...(data || {}) }),
            };
          },
        };
      },
    };
  },
};

let clock = 1_000_000;
const env = {
  BKASH_NUMBER: '01700000000',
  NAGAD_NUMBER: ' 01722222222 ',
  BINANCE_PAY_ID: '  binance-id ',
  CRYPTO_USDT_TRC20: 'TENVTRC20',
  CRYPTO_USDT_BEP20: ' 0xBEP20 ',
};
const catalog = createBillingCatalog({
  getFirestore: () => firestore,
  getEnv: () => env,
  normalizePacksFn: normalizePacks,
  now: () => clock,
});

const packs = await catalog.getBillingPacks();
assert.equal(packs.starter_60.baseMinutes, 90);
assert.equal(packs.pro_180.baseMinutes, 180);
assert.equal(reads, 1);
assert.equal(
  await catalog.getBillingPacks(),
  packs,
  'cached packs are returned within 60 seconds'
);
assert.equal(reads, 1);

clock += 59_999;
await catalog.getBillingPacks();
assert.equal(reads, 1);
clock += 1;
await catalog.getBillingPacks();
assert.equal(reads, 2);

await catalog.getBillingPacks({ fresh: true });
assert.equal(reads, 3);
catalog.invalidateMinutePacksCache();
await catalog.getBillingPacks();
assert.equal(reads, 4);

failReads = true;
const fallback = await catalog.getBillingPacks({ fresh: true });
assert.equal(fallback.starter_60.baseMinutes, 90);
failReads = false;

const gateways = await catalog.getDepositGateways();
assert.deepEqual(gateways, {
  bkashNum: '01711111111',
  nagadNum: '01722222222',
  binancePayId: 'binance-id',
  trc20Addr: 'TTRC20',
  bep20Addr: '0xBEP20',
});

failReads = true;
const envGateways = await catalog.getDepositGateways();
assert.deepEqual(envGateways, {
  bkashNum: '01700000000',
  nagadNum: '01722222222',
  binancePayId: 'binance-id',
  trc20Addr: 'TENVTRC20',
  bep20Addr: '0xBEP20',
});
failReads = false;

const noDbCatalog = createBillingCatalog({
  getFirestore: () => null,
  getEnv: () => ({}),
  normalizePacksFn: normalizePacks,
});
assert.deepEqual(await noDbCatalog.getBillingPacks(), normalizePacks(null));
assert.deepEqual(await noDbCatalog.getDepositGateways(), {
  bkashNum: '',
  nagadNum: '',
  binancePayId: '',
  trc20Addr: '',
  bep20Addr: '',
});

console.log('billing catalog checks passed');
