import { cutoffIso, csvFilename, toCsv } from './csv.js';
import { normalizeProviderId } from '../billing/provider_costs.js';

const MAX_ROWS = 5000;

function iso(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  if (typeof value.toMillis === 'function') {
    return new Date(value.toMillis()).toISOString();
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

function millis(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.getTime() : 0;
}

function inRange(row, cutoff, fields) {
  if (!cutoff) return true;
  const cutoffMs = Date.parse(cutoff);
  for (const field of fields) {
    const ts = millis(row[field]);
    if (ts) return ts >= cutoffMs;
  }
  // Unknown timestamps are kept so an export never silently loses a row.
  return true;
}

async function loadRows(firestore, name, orderField) {
  const collection = firestore.collection(name);
  try {
    const snap = await collection.orderBy(orderField, 'desc').limit(MAX_ROWS).get();
    return snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
  } catch (_) {
    const snap = await collection.limit(MAX_ROWS).get();
    return snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
  }
}

async function loadUnordered(firestore, name) {
  const snap = await firestore.collection(name).limit(MAX_ROWS).get();
  return snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
}

async function loadAuthPhones(auth, rows) {
  const phones = new Map();
  if (!auth || typeof auth.getUsers !== 'function') return phones;
  const uids = rows.map((row) => row.id).filter(Boolean);
  for (let i = 0; i < uids.length; i += 100) {
    try {
      const result = await auth.getUsers(
        uids.slice(i, i + 100).map((uid) => ({ uid }))
      );
      for (const user of result.users || []) {
        if (user.phoneNumber) phones.set(user.uid, user.phoneNumber);
      }
    } catch (_) {
      // Keep the export working even if Auth lookup is unavailable.
    }
  }
  return phones;
}

function maskPhone(phone) {
  const value = String(phone || '');
  return value ? `••••${value.slice(-4)}` : '';
}

function rechargesCsv(rows) {
  return {
    headers: [
      'transactionId',
      'userId',
      'userPhone',
      'packId',
      'minutesAdded',
      'amountPaid',
      'currency',
      'paymentMethod',
      'status',
      'refundStatus',
      'createdAt',
    ],
    rows: rows.map((row) => [
      row.transactionId || row.id,
      row.userId,
      maskPhone(row.userPhone),
      row.packId,
      row.minutesAdded,
      row.amountPaid,
      row.currency,
      row.paymentMethod,
      row.status,
      row.refundStatus,
      iso(row.createdAt),
    ]),
  };
}

function ledgerCsv(rows) {
  return {
    headers: [
      'recordId',
      'callId',
      'timestamp',
      'callerId',
      'calleeId',
      'minuteIndex',
      'durationSeconds',
      'retailBdt',
      'geminiCostUsd',
      'costBdt',
      'netProfitBdt',
      'translationProvider',
      'providerCostUsd',
    ],
    rows: rows.map((row) => [
      row.recordId || row.id,
      row.callId,
      iso(row.timestamp),
      row.callerId,
      row.calleeId,
      row.minuteIndex,
      row.durationSeconds,
      row.retailBdt ?? row.retailRateBdt,
      row.geminiCostUsd ?? row.providerCostUsd ?? '',
      row.costBdt,
      row.netProfitBdt,
      normalizeProviderId(row.translationProvider || 'gemini'),
      row.providerCostUsd ?? row.geminiCostUsd ?? '',
    ]),
  };
}

function p2pCsv(transfers, payments) {
  const rows = [
    ...transfers.map((row) => [
      'minute_transfer',
      row.id,
      iso(row.createdAt),
      row.fromUserId,
      row.toUserId,
      row.minutes,
      row.amount,
      row.usdAmount,
      row.method || 'Livocal Wallet',
      row.status,
      row.note,
    ]),
    ...payments.map((row) => [
      'payment',
      row.id,
      iso(row.createdAt),
      row.senderId || row.fromUserId,
      row.recipientId || row.toUserId,
      '',
      row.amount,
      row.currency,
      row.paymentMethod || row.method || row.type,
      row.status,
      row.note,
    ]),
  ];
  return {
    headers: [
      'kind',
      'id',
      'createdAt',
      'fromUserId',
      'toUserId',
      'minutes',
      'amount',
      'usdAmountOrCurrency',
      'method',
      'status',
      'note',
    ],
    rows,
  };
}

function paymentsCsv(rows) {
  return {
    headers: [
      'id',
      'userId',
      'packId',
      'minutes',
      'amount',
      'currency',
      'paymentMethod',
      'trxId',
      'status',
      'createdAt',
    ],
    rows: rows.map((row) => [
      row.id,
      row.userId,
      row.packId,
      row.minutes,
      row.amount,
      row.currency,
      row.paymentMethod,
      row.trxId,
      row.status,
      iso(row.createdAt),
    ]),
  };
}

function usersCsv(rows, phones) {
  return {
    headers: ['uid', 'name', 'phoneMasked', 'activityStatus', 'spokenLanguage'],
    rows: rows.map((row) => [
      row.id,
      row.name,
      maskPhone(phones.get(row.id)),
      row.activityStatus,
      row.spokenLanguage,
    ]),
  };
}

export async function buildExport({ firestore, auth, type, days }) {
  const cutoff = cutoffIso(days);
  let table;
  if (type === 'recharges') {
    const rows = (await loadRows(firestore, 'recharge_transactions', 'createdAt')).filter(
      (row) => inRange(row, cutoff, ['createdAt'])
    );
    table = rechargesCsv(rows);
  } else if (type === 'ledger') {
    const rows = (await loadRows(firestore, 'call_billing_records', 'timestamp')).filter(
      (row) => inRange(row, cutoff, ['timestamp', 'createdAt'])
    );
    table = ledgerCsv(rows);
  } else if (type === 'p2p') {
    const transfers = (
      await loadRows(firestore, 'p2p_transfers', 'createdAt')
    ).filter((row) => inRange(row, cutoff, ['createdAt']));
    const payments = (
      await loadRows(firestore, 'p2p_payments', 'createdAt')
    ).filter((row) => inRange(row, cutoff, ['createdAt']));
    table = p2pCsv(transfers, payments);
  } else if (type === 'payments') {
    const rows = (await loadRows(firestore, 'payment_requests', 'createdAt')).filter(
      (row) => inRange(row, cutoff, ['createdAt'])
    );
    table = paymentsCsv(rows);
  } else if (type === 'users') {
    const rows = await loadUnordered(firestore, 'users');
    const phones = await loadAuthPhones(auth, rows);
    table = usersCsv(rows, phones);
  } else {
    return null;
  }

  return {
    type,
    rowCount: table.rows.length,
    filename: csvFilename(type),
    csv: toCsv(table.headers, table.rows),
  };
}
