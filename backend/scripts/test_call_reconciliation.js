import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  clampConnectedAtMs,
  expectedBilledMinutes,
} from '../services/billing/reconcile.js';

const now = Date.parse('2026-12-11T12:00:00.000Z');
const created = now - 10 * 60 * 1000;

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

// A missing/invalid connect time falls back to creation time, never to an
// attacker-controlled duration.
assert.equal(
  clampConnectedAtMs({ connectedAtMs: 0, createdAtMs: created, nowMs: now }),
  created
);

assert.equal(expectedBilledMinutes(0), 0);
assert.equal(expectedBilledMinutes(1), 1);
assert.equal(expectedBilledMinutes(60), 1);
assert.equal(expectedBilledMinutes(61), 2);
assert.equal(expectedBilledMinutes(24 * 60 * 60), 1440);
assert.equal(expectedBilledMinutes(48 * 60 * 60), 1440);

// The endpoint must reconcile from the stored ledger, not the request body.
const source = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const start = source.indexOf("app.post('/api/wallet/call-end'");
assert.ok(start > 0);
const body = source.slice(start, start + 7000);
assert.match(body, /clampConnectedAtMs/);
assert.match(body, /expectedBilledMinutes/);
assert.match(body, /billedSnap\.size/);
assert.doesNotMatch(body, /finalBilledMinutes\s*=\s*clientMinutes/);
assert.match(body, /callData\?\.callerId/);

console.log('Call billing reconciliation checks: PASS');
