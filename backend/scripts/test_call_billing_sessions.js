import assert from 'node:assert/strict';
import { createCallBillingSessions } from '../services/calls/billing_sessions.js';

const OPEN = 1;
const CLOSED = 3;

function makeSocket(readyState = OPEN) {
  const events = [];
  return {
    readyState,
    events,
    send(payload) {
      events.push(['send', JSON.parse(payload)]);
    },
    close(code, reason) {
      events.push(['close', code, reason]);
    },
  };
}

async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

{
  const clearedLocal = [];
  const clearedShared = [];
  const finalized = [];
  const logs = [];
  let nowValue = 5000;
  let db = { name: 'db' };
  const registry = createCallBillingSessions({
    getFirestore: () => db,
    clearCallProviderPin: (key) => clearedLocal.push(key),
    clearSharedCallProviderPin: (fs, key) => {
      clearedShared.push([fs, key]);
    },
    finalizeCallBilling: async (options) => {
      finalized.push(options);
      return { status: 200 };
    },
    openReadyState: OPEN,
    now: () => nowValue++,
    logger: {
      log: (...args) => logs.push(['log', ...args]),
      warn: (...args) => logs.push(['warn', ...args]),
      error: (...args) => logs.push(['error', ...args]),
    },
  });

  registry.finalizeBillingSession('missing');
  assert.deepEqual(clearedLocal, ['missing']);
  assert.deepEqual(clearedShared, [[db, 'missing']]);
  assert.equal(logs.length, 0);

  registry.finalizeBillingSession('');
  assert.deepEqual(clearedLocal, ['missing']);

  registry.finalizeBillingSession('s1');
  assert.equal(clearedLocal.length, 2);
  assert.equal(logs.length, 0);
}

{
  const clearedLocal = [];
  const clearedShared = [];
  const finalized = [];
  const logs = [];
  let db = { name: 'db' };
  const registry = createCallBillingSessions({
    getFirestore: () => db,
    clearCallProviderPin: (key) => clearedLocal.push(key),
    clearSharedCallProviderPin: (fs, key) => {
      clearedShared.push([fs, key]);
    },
    finalizeCallBilling: async (options) => {
      finalized.push(options);
      return options.callerUid === 'warn'
        ? { status: 503 }
        : options.callerUid === 'throw'
          ? Promise.reject(new Error('reconcile failed'))
          : { status: 200 };
    },
    openReadyState: OPEN,
    now: () => 5000,
    logger: {
      log: (...args) => logs.push(['log', ...args]),
      warn: (...args) => logs.push(['warn', ...args]),
      error: (...args) => logs.push(['error', ...args]),
    },
  });

  const pendingSocket = makeSocket(OPEN);
  const linkedSocket = makeSocket(OPEN);
  const closedSocket = makeSocket(CLOSED);
  registry.pendingCalleeSockets.set('s1', { ws: pendingSocket, start: () => {} });
  registry.linkedCalleeSockets.set('s1', linkedSocket);

  registry.callBillingSessions.set('s1', {
    callId: 'call-1',
    callerUid: 'u1',
    disconnectTimer: setTimeout(() => {}, 100000),
    meteringInterval: setInterval(() => {}, 100000),
    billingInFlight: Promise.resolve(),
  });
  registry.callBillingSessions.set('s2', {
    callId: 'call-2',
    callerUid: 'warn',
    billingInFlight: Promise.resolve(),
  });
  registry.callBillingSessions.set('s3', {
    callId: 'call-3',
    callerUid: 'throw',
    billingInFlight: Promise.resolve(),
  });
  registry.callBillingSessions.set('already', { finalized: true });

  registry.finalizeBillingSession('s1');
  assert.equal(registry.callBillingSessions.has('s1'), false);
  assert.equal(registry.pendingCalleeSockets.has('s1'), false);
  assert.equal(registry.linkedCalleeSockets.has('s1'), false);
  assert.deepEqual(pendingSocket.events, [
    ['send', { type: 'call_ended', reason: 'caller_session_ended' }],
    ['close', 1000, 'Call ended'],
  ]);
  assert.deepEqual(linkedSocket.events, pendingSocket.events);
  assert.deepEqual(closedSocket.events, []);
  assert.deepEqual(clearedLocal, ['s1']);
  assert.deepEqual(clearedShared, [[db, 's1']]);
  assert.equal(logs[0][0], 'log');
  assert.match(logs[0][1], /Session finalized and cleaned up for: s1/);

  registry.finalizeBillingSession('s2');
  registry.finalizeBillingSession('s3');
  registry.finalizeBillingSession('already');
  await flush();
  assert.deepEqual(finalized, [
    {
      firestore: db,
      callId: 'call-1',
      callerUid: 'u1',
      nowMs: 5000,
    },
    {
      firestore: db,
      callId: 'call-2',
      callerUid: 'warn',
      nowMs: 5000,
    },
    {
      firestore: db,
      callId: 'call-3',
      callerUid: 'throw',
      nowMs: 5000,
    },
  ]);
  assert.ok(logs.some((row) => row[0] === 'warn' && row[1].includes('returned 503')));
  assert.ok(
    logs.some(
      (row) =>
        row[0] === 'error' &&
        row[1].includes('Finalize reconciliation failed for s3') &&
        row[2] === 'reconcile failed'
    )
  );

  registry.pendingCalleeSockets.set('raw', pendingSocket);
  registry.closeAssociatedCalleeSockets('raw', 'custom_reason');
  assert.equal(registry.pendingCalleeSockets.has('raw'), false);
  assert.deepEqual(pendingSocket.events.slice(-2), [
    ['send', { type: 'call_ended', reason: 'custom_reason' }],
    ['close', 1000, 'Call ended'],
  ]);

  db = null;
  registry.callBillingSessions.set('s4', {
    callId: 'call-4',
    callerUid: 'u4',
  });
  registry.finalizeBillingSession('s4');
  await flush();
  assert.equal(finalized.length, 3);
}

console.log('call billing session checks passed');
