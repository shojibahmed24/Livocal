import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  clampConnectedAtMs,
  expectedBilledMinutes,
  finalBillingRecordId,
  shouldReconcile,
  sumBilledMinutes,
} from '../services/billing/reconcile.js';

const now = Date.parse('2026-12-11T12:00:00.000Z');
const created = now - 10 * 60 * 1000;

// Missing connect time means the call never connected: never bill it.
assert.equal(
  clampConnectedAtMs({ connectedAtMs: 0, createdAtMs: created, nowMs: now }),
  0
);

// A peer cannot backdate the connection before the call was created.
assert.equal(
  clampConnectedAtMs({
    connectedAtMs: created - 24 * 60 * 60 * 1000,
    createdAtMs: created,
    nowMs: now,
  }),
  created
);

// A future timestamp is clamped to now.
assert.equal(
  clampConnectedAtMs({
    connectedAtMs: now + 60_000,
    createdAtMs: created,
    nowMs: now,
  }),
  now
);

assert.equal(expectedBilledMinutes(0), 0);
assert.equal(expectedBilledMinutes(1), 1);
assert.equal(expectedBilledMinutes(60), 1);
assert.equal(expectedBilledMinutes(61), 2);
assert.equal(expectedBilledMinutes(24 * 60 * 60), 1440);
assert.equal(expectedBilledMinutes(48 * 60 * 60), 1440);

// Unanswered/fallback calls have no ledger row and must never be charged.
assert.equal(
  shouldReconcile({
    translatedCall: true,
    callerOwnsBilling: true,
    alreadyBilled: 0,
    connectedAtMs: created,
    durationSeconds: 45,
  }),
  false
);
assert.equal(
  shouldReconcile({
    translatedCall: true,
    callerOwnsBilling: true,
    alreadyBilled: 1,
    connectedAtMs: 0,
    durationSeconds: 0,
  }),
  false
);
assert.equal(
  shouldReconcile({
    translatedCall: true,
    callerOwnsBilling: true,
    alreadyBilled: 1,
    connectedAtMs: created,
    durationSeconds: 65,
  }),
  true
);

// The ledger stores minutes, not just record count (a final row can hold N).
assert.equal(
  sumBilledMinutes([{}, { deductedAtEnd: 2 }, { deductedAtEnd: 3 }]),
  6
);
assert.equal(finalBillingRecordId('call_1'), 'call_1_end');

// The endpoint must reconcile from the stored ledger, not the request body.
const source = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const start = source.indexOf("app.post('/api/wallet/call-end'");
assert.ok(start > 0);
const routeBody = source.slice(start, start + 1200);
assert.match(routeBody, /finalizeCallBilling/);

const service = fs.readFileSync(
  new URL('../services/billing/reconcile_call.js', import.meta.url),
  'utf8'
);
assert.match(service, /clampConnectedAtMs/);
assert.match(service, /expectedBilledMinutes/);
assert.match(service, /shouldReconcile/);
assert.match(service, /sumBilledMinutes/);
assert.match(service, /finalBillingRecordId/);
assert.match(service, /translationStartedAt/);
assert.doesNotMatch(service, /finalBilledMinutes\s*=\s*clientMinutes/);
assert.match(service, /callData\?\.callerId/);

// The relay must record the real translation start, not the client.
assert.match(source, /translationStartedAt:\s*FieldValue\.serverTimestamp\(\)/);

console.log('Call billing reconciliation checks: PASS');
