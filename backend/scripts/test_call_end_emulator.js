import assert from 'node:assert/strict';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { finalizeCallBilling } from '../services/billing/reconcile_call.js';
import { providerMinuteCostUsd } from '../services/billing/provider_costs.js';

const geminiMinuteCostUsd = providerMinuteCostUsd('gemini');
const sonioxMinuteCostUsd = providerMinuteCostUsd('soniox');

process.env.GCLOUD_PROJECT = 'demo-livocal';
process.env.FIRESTORE_EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
if (!getApps().length) initializeApp({ projectId: 'demo-livocal' });
const db = getFirestore();

const now = Date.now();
const ts = (ms) => Timestamp.fromMillis(ms);

await db.collection('calls').doc('c1').set({
  callerId: 'alice',
  calleeId: 'bob',
  translationEnabled: true,
  createdAt: ts(now - 120000),
  translationStartedAt: ts(now - 65000),
  status: 'connected',
});
await db.collection('calls').doc('c2').set({
  callerId: 'alice',
  calleeId: 'bob',
  translationEnabled: true,
  createdAt: ts(now - 120000),
  connectedAt: ts(now - 65000),
  status: 'connected',
});
await db.collection('calls').doc('c3').set({
  callerId: 'alice',
  calleeId: 'bob',
  translationEnabled: false,
  createdAt: ts(now - 120000),
  connectedAt: ts(now - 65000),
  status: 'connected',
});
await db
  .collection('users')
  .doc('alice')
  .collection('wallet')
  .doc('current')
  .set({ balanceMinutes: 5, trialMinutes: 0 });
await db.collection('call_billing_records').doc('c1_1').set({
  callId: 'c1',
  callerId: 'alice',
  durationSeconds: 60,
  minuteIndex: 1,
});

const first = await finalizeCallBilling({
  firestore: db,
  callId: 'c1',
  callerUid: 'alice',
  nowMs: now,
});
assert.equal(first.status, 200);
assert.equal(first.body.finalBilledMinutes, 2);

const wallet = await db
  .collection('users')
  .doc('alice')
  .collection('wallet')
  .doc('current')
  .get();
assert.equal(wallet.data().balanceMinutes, 4);
const endRecord = await db.collection('call_billing_records').doc('c1_end').get();
assert.equal(endRecord.exists, true);
assert.equal(endRecord.data().deductedAtEnd, 1);
assert.equal(endRecord.data().translationProvider, 'gemini');
assert.equal(endRecord.data().providerCostUsd, geminiMinuteCostUsd);
assert.equal(endRecord.data().geminiCostUsd, geminiMinuteCostUsd);
assert.equal(endRecord.data().retailBdt, 20);
assert.equal(endRecord.data().costBdt, geminiMinuteCostUsd * 120);
assert.equal(endRecord.data().netProfitBdt, 20 - geminiMinuteCostUsd * 120);
const summary = await db.collection('call_summaries').doc('c1').get();
assert.equal(summary.data().totalMinutesBilled, 2);

// No ledger row (unanswered/fallback) must not charge.
const fallback = await finalizeCallBilling({
  firestore: db,
  callId: 'c2',
  callerUid: 'alice',
  nowMs: now,
});
assert.equal(fallback.body.finalBilledMinutes, 0);
const afterFallback = await db
  .collection('users')
  .doc('alice')
  .collection('wallet')
  .doc('current')
  .get();
assert.equal(afterFallback.data().balanceMinutes, 4);

// Untranslated calls are free.
const direct = await finalizeCallBilling({
  firestore: db,
  callId: 'c3',
  callerUid: 'alice',
  nowMs: now,
});
assert.equal(direct.body.finalBilledMinutes, 0);

// A callee cannot trigger a caller charge or rewrite the summary.
const callee = await finalizeCallBilling({
  firestore: db,
  callId: 'c1',
  callerUid: 'bob',
  nowMs: now,
});
assert.equal(callee.body.billedByPeer, true);
const afterCallee = await db
  .collection('users')
  .doc('alice')
  .collection('wallet')
  .doc('current')
  .get();
assert.equal(afterCallee.data().balanceMinutes, 4);

// Repeating call-end does not deduct twice.
const repeat = await finalizeCallBilling({
  firestore: db,
  callId: 'c1',
  callerUid: 'alice',
  nowMs: now,
});
assert.equal(repeat.body.finalBilledMinutes, 2);
const afterRepeat = await db
  .collection('users')
  .doc('alice')
  .collection('wallet')
  .doc('current')
  .get();
assert.equal(afterRepeat.data().balanceMinutes, 4);

await db.collection('call_summaries').doc('c1').set(
  {
    totalDurationSeconds: 999,
    totalMinutesBilled: 9,
    callerId: 'alice',
    calleeId: 'bob',
    endedAt: new Date().toISOString(),
  },
  { merge: true }
);
await db.collection('calls').doc('c1').delete();
const immutable = await finalizeCallBilling({
  firestore: db,
  callId: 'c1',
  callerUid: 'alice',
  nowMs: now,
});
assert.equal(immutable.body.alreadyFinalized, true);
assert.equal(immutable.body.finalBilledMinutes, 9);
const preserved = await db.collection('call_summaries').doc('c1').get();
assert.equal(preserved.data().totalMinutesBilled, 9);
assert.equal(preserved.data().totalDurationSeconds, 999);

// Provider-specific reconciliation: Soniox end row records provider and cost.
await db.collection('calls').doc('c4').set({
  callerId: 'alice',
  calleeId: 'bob',
  translationEnabled: true,
  translationProvider: 'soniox',
  createdAt: ts(now - 120000),
  translationStartedAt: ts(now - 65000),
  status: 'connected',
});
await db.collection('call_billing_records').doc('c4_1').set({
  callId: 'c4',
  callerId: 'alice',
  durationSeconds: 60,
  minuteIndex: 1,
  translationProvider: 'soniox',
  providerCostUsd: sonioxMinuteCostUsd,
  geminiCostUsd: sonioxMinuteCostUsd,
});
const soniox = await finalizeCallBilling({
  firestore: db,
  callId: 'c4',
  callerUid: 'alice',
  nowMs: now,
});
assert.equal(soniox.status, 200);
assert.equal(soniox.body.finalBilledMinutes, 2);
const sonioxEnd = await db.collection('call_billing_records').doc('c4_end').get();
assert.equal(sonioxEnd.exists, true);
assert.equal(sonioxEnd.data().deductedAtEnd, 1);
assert.equal(sonioxEnd.data().translationProvider, 'soniox');
assert.equal(sonioxEnd.data().providerCostUsd, sonioxMinuteCostUsd);
assert.equal(sonioxEnd.data().geminiCostUsd, sonioxMinuteCostUsd);
assert.equal(sonioxEnd.data().retailBdt, 20);
assert.equal(sonioxEnd.data().costBdt, sonioxMinuteCostUsd * 120);
assert.equal(sonioxEnd.data().netProfitBdt, 20 - sonioxMinuteCostUsd * 120);
const sonioxSummary = await db.collection('call_summaries').doc('c4').get();
assert.equal(sonioxSummary.data().translationProvider, 'soniox');
assert.equal(sonioxSummary.data().providerCostUsd, sonioxMinuteCostUsd * 2);

console.log('Call-end emulator checks: PASS');
