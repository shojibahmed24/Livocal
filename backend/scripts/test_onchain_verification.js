import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BSC_USDT_CONTRACT,
  TRON_USDT_CONTRACT,
  verifyTronUsdtTransaction,
  verifyBep20UsdtReceipt,
} from '../services/billing/onchain.js';

const depositTron = 'TXztYG8zHPCZNdZqK5oodVWQVL2322mgpf';
const depositBsc = '0x4838B106FCe9647Bdf1E7877BF73cE8B0BAD5f97';

const tronTx = {
  hash: 'a'.repeat(64),
  contractRet: 'SUCCESS',
  confirmed: true,
  ownerAddress: 'FromAddress',
  timestamp: 1_800_000_000_000,
  trc20TransferInfo: [
    {
      symbol: 'USDT',
      contract_address: TRON_USDT_CONTRACT,
      to_address: depositTron,
      from_address: 'SenderTron',
      decimals: 6,
      amount_str: '25000000',
    },
  ],
};
const tronOk = verifyTronUsdtTransaction({
  data: tronTx,
  expectedDeposit: depositTron,
  expectedAmount: 25,
});
assert.equal(tronOk.verified, true);
assert.equal(tronOk.confirmed, true);
assert.equal(tronOk.details.tokenMatches, true);
assert.equal(tronOk.details.amountTransferred, 25);

assert.equal(
  verifyTronUsdtTransaction({
    data: {
      ...tronTx,
      trc20TransferInfo: [
        {
          ...tronTx.trc20TransferInfo[0],
          symbol: 'USDT',
          contract_address: 'TFakeTokenContract1111111111111111111111',
        },
      ],
    },
    expectedDeposit: depositTron,
    expectedAmount: 25,
  }).verified,
  false,
  'fake TRON token contract rejected even with USDT symbol'
);
assert.equal(
  verifyTronUsdtTransaction({
    data: { ...tronTx, confirmed: false },
    expectedDeposit: depositTron,
    expectedAmount: 25,
  }).verified,
  false,
  'unconfirmed TRON tx rejected'
);
assert.equal(
  verifyTronUsdtTransaction({
    data: tronTx,
    expectedDeposit: depositTron,
    expectedAmount: 24,
  }).verified,
  false,
  'wrong TRON amount rejected'
);
assert.equal(
  verifyTronUsdtTransaction({
    data: tronTx,
    expectedDeposit: depositTron,
    expectedAmount: 0,
  }).verified,
  false,
  'missing TRON expected amount rejected'
);

const transferTopic =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const padAddress = (addr) => '0x' + addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const amountHex = (n) => '0x' + BigInt(Math.round(n * 1e6)) * 10n ** 12n === undefined
  ? '0x0'
  : '0x' + (BigInt(Math.round(n)) * 10n ** 18n).toString(16);

const validLog = {
  address: BSC_USDT_CONTRACT,
  topics: [transferTopic, padAddress('0x1111111111111111111111111111111111111111'), padAddress(depositBsc)],
  data: '0x' + (25n * 10n ** 18n).toString(16),
};
const validReceipt = {
  transactionHash: '0x' + 'b'.repeat(64),
  status: '0x1',
  from: '0x1111111111111111111111111111111111111111',
  to: BSC_USDT_CONTRACT,
  blockNumber: '0x64', // 100
  logs: [validLog],
};
const bscOk = verifyBep20UsdtReceipt({
  receipt: validReceipt,
  latestBlockNumber: '0x6f', // 111 -> 12 confirmations
  expectedDeposit: depositBsc,
  expectedAmount: 25,
  minConfirmations: 12,
});
assert.equal(bscOk.verified, true);
assert.equal(bscOk.confirmed, true);
assert.equal(bscOk.details.confirmations, 12);
assert.equal(bscOk.details.tokenMatches, true);
assert.equal(bscOk.details.amountTransferred, 25);

assert.equal(
  verifyBep20UsdtReceipt({
    receipt: validReceipt,
    latestBlockNumber: '0x6e', // 110 -> 11 confirmations
    expectedDeposit: depositBsc,
    expectedAmount: 25,
    minConfirmations: 12,
  }).verified,
  false,
  'insufficient BSC confirmations rejected'
);
assert.equal(
  verifyBep20UsdtReceipt({
    receipt: {
      ...validReceipt,
      logs: [{ ...validLog, address: '0x2222222222222222222222222222222222222222' }],
    },
    latestBlockNumber: '0x6f',
    expectedDeposit: depositBsc,
    expectedAmount: 25,
  }).verified,
  false,
  'fake BSC token contract rejected'
);
assert.equal(
  verifyBep20UsdtReceipt({
    receipt: {
      ...validReceipt,
      logs: [],
      to: depositBsc,
    },
    latestBlockNumber: '0x6f',
    expectedDeposit: depositBsc,
    expectedAmount: 25,
  }).verified,
  false,
  'direct/non-USDT BSC transfer rejected'
);
assert.equal(
  verifyBep20UsdtReceipt({
    receipt: validReceipt,
    latestBlockNumber: '0x6f',
    expectedDeposit: depositBsc,
    expectedAmount: 24,
  }).verified,
  false,
  'wrong BSC amount rejected'
);

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.ok(serverSource.includes('verifyTronUsdtTransaction'), 'route uses TRON verifier helper');
assert.ok(serverSource.includes('verifyBep20UsdtReceipt'), 'route uses BSC verifier helper');
assert.ok(
  serverSource.includes("eth_blockNumber"),
  'BSC verifier reads latest block for confirmations'
);
assert.ok(
  !/t\.symbol === 'USDT' \|\| t\.to_address === expectedDeposit/.test(serverSource),
  'old TRON symbol-or-recipient bypass removed'
);
assert.ok(
  !/receipt\.to\.toLowerCase\(\) === expectedDeposit\.toLowerCase\(\)/.test(serverSource),
  'old direct BSC fallback removed'
);

console.log('onchain verification checks passed');
