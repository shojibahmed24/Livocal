// Canonical mainnet USDT contracts. Do not trust token symbols from responses.
export const TRON_USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export const BSC_USDT_CONTRACT = '0x55d398326f99059fF775485246999027B3197955';
export const TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const DEFAULT_MIN_BSC_CONFIRMATIONS = 12;
const USDT_DECIMALS = 6;
const BSC_USDT_DECIMALS = 18;
const AMOUNT_TOLERANCE = 1e-6;

function amountsMatch(transferred, expected) {
  const expectedNumber = Number(expected);
  if (!Number.isFinite(expectedNumber) || expectedNumber <= 0) return false;
  if (!Number.isFinite(transferred) || transferred <= 0) return false;
  return Math.abs(transferred - expectedNumber) <= AMOUNT_TOLERANCE;
}

function parseHexNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const cleaned = value.trim();
    if (!cleaned) return 0;
    const parsed = cleaned.startsWith('0x')
      ? parseInt(cleaned, 16)
      : parseInt(cleaned, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function verifyTronUsdtTransaction({
  data,
  expectedDeposit,
  expectedAmount,
}) {
  const hash = String(data?.hash || '');
  const isSuccess = data?.contractRet === 'SUCCESS';
  const confirmationCount = Number(data?.confirmations);
  const confirmed = Boolean(
    data?.confirmed === true &&
      (!Number.isFinite(confirmationCount) || confirmationCount >= 1)
  );

  let recipientMatches = false;
  let tokenMatches = false;
  let amountTransferred = 0;
  let toRecipient = '';
  let fromSender = '';

  const transfers = Array.isArray(data?.trc20TransferInfo)
    ? data.trc20TransferInfo
    : [];
  for (const transfer of transfers) {
    const contract = String(
      transfer?.contract_address || transfer?.contractAddress || ''
    );
    if (contract !== TRON_USDT_CONTRACT) continue;
    let amount = 0;
    try {
      const decimals = Number(transfer?.decimals) || USDT_DECIMALS;
      const raw = Number(transfer?.amount_str || transfer?.amount || 0);
      amount = raw / Math.pow(10, decimals);
    } catch (_) {
      amount = 0;
    }
    amountTransferred += amount;
    if (!tokenMatches) {
      tokenMatches = true;
      fromSender = String(transfer?.from_address || '');
    }
    if (String(transfer?.to_address || '') === String(expectedDeposit || '')) {
      recipientMatches = true;
      toRecipient = String(transfer?.to_address || '');
    }
  }

  const amountMatches = amountsMatch(amountTransferred, expectedAmount);
  const isFullyVerified = Boolean(
    isSuccess && confirmed && tokenMatches && recipientMatches && amountMatches
  );

  return {
    verified: isFullyVerified,
    status: isSuccess ? 'SUCCESS' : 'FAILED',
    confirmed,
    details: {
      hash: hash || String(data?.hash || ''),
      from: fromSender || data?.ownerAddress || '-',
      to: toRecipient || '-',
      expectedRecipient: expectedDeposit,
      recipientMatches,
      tokenMatches,
      amountTransferred,
      expectedAmount: expectedAmount || 0,
      amountMatches,
      confirmed,
      timestamp: data?.timestamp ? new Date(data.timestamp).toISOString() : null,
      explorerUrl: `https://tronscan.org/#/transaction/${hash}`,
    },
  };
}

export function verifyBep20UsdtReceipt({
  receipt,
  latestBlockNumber,
  expectedDeposit,
  expectedAmount,
  minConfirmations = DEFAULT_MIN_BSC_CONFIRMATIONS,
}) {
  const isSuccess = receipt?.status === '0x1';
  const txBlock = parseHexNumber(receipt?.blockNumber);
  const latestBlock = parseHexNumber(latestBlockNumber);
  const confirmations =
    txBlock > 0 && latestBlock >= txBlock ? latestBlock - txBlock + 1 : 0;
  const required = Math.max(
    1,
    Number.isFinite(Number(minConfirmations))
      ? Number(minConfirmations)
      : DEFAULT_MIN_BSC_CONFIRMATIONS
  );
  const confirmed = confirmations >= required;
  const expectedLower = String(expectedDeposit || '').toLowerCase();
  const expectedTopic = expectedLower
    ? '0x' + expectedLower.replace(/^0x/, '').padStart(64, '0')
    : '';

  let tokenMatches = false;
  let recipientMatches = false;
  let totalRaw = 0n;
  let fromAddress = receipt?.from || '';
  let toAddress = '';

  for (const log of Array.isArray(receipt?.logs) ? receipt.logs : []) {
    if (String(log?.address || '').toLowerCase() !== BSC_USDT_CONTRACT.toLowerCase()) {
      continue;
    }
    const topics = Array.isArray(log?.topics) ? log.topics : [];
    if (topics.length < 3) continue;
    if (String(topics[0] || '').toLowerCase() !== TRANSFER_TOPIC) continue;
    const toTopic = String(topics[2] || '').toLowerCase();
    if (toTopic !== expectedTopic) continue;
    if (!/^0x[0-9a-fA-F]+$/.test(String(log?.data || '')) || log.data === '0x') {
      continue;
    }
    let value = 0n;
    try {
      value = BigInt(log.data);
    } catch (_) {
      continue;
    }
    if (value <= 0n) continue;
    tokenMatches = true;
    recipientMatches = true;
    totalRaw += value;
    toAddress = '0x' + toTopic.slice(-40);
    const fromTopic = String(topics[1] || '');
    if (/^0x[0-9a-fA-F]{64}$/.test(fromTopic)) {
      fromAddress = '0x' + fromTopic.slice(-40);
    }
  }

  const amountTransferred = tokenMatches
    ? Number(totalRaw) / 10 ** BSC_USDT_DECIMALS
    : 0;
  const amountMatches = amountsMatch(amountTransferred, expectedAmount);
  const isFullyVerified = Boolean(
    isSuccess &&
      confirmed &&
      tokenMatches &&
      recipientMatches &&
      amountMatches
  );

  return {
    verified: isFullyVerified,
    status: isSuccess ? 'SUCCESS' : 'REVERTED',
    confirmed,
    confirmations,
    details: {
      hash: receipt?.transactionHash || '',
      blockNumber: txBlock,
      from: fromAddress || receipt?.from || '-',
      to: toAddress || '-',
      expectedRecipient: expectedDeposit,
      recipientMatches,
      tokenMatches,
      amountTransferred,
      expectedAmount: expectedAmount || 0,
      amountMatches,
      confirmations,
      minConfirmations: required,
      explorerUrl: `https://bscscan.com/tx/${receipt?.transactionHash || ''}`,
    },
  };
}
