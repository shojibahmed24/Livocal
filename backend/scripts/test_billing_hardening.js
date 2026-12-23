import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  billedMinutesAt,
  minutesDueForSession,
} from '../services/billing/metering.js';

// Time-anchored billing: minute 1 is charged upfront, and every elapsed
// minute boundary after that is due even if a socket tick was missed.
const t0 = 1_800_000_000_000;
assert.equal(billedMinutesAt({ startedAtMs: t0, nowMs: t0 }), 1);
assert.equal(billedMinutesAt({ startedAtMs: t0, nowMs: t0 + 59_000 }), 1);
assert.equal(billedMinutesAt({ startedAtMs: t0, nowMs: t0 + 60_001 }), 2);
assert.equal(billedMinutesAt({ startedAtMs: t0, nowMs: t0 + 185_000 }), 4);
assert.equal(
  billedMinutesAt({ startedAtMs: t0, nowMs: t0 + 48 * 60 * 60 * 1000 }),
  1440
);
assert.equal(
  minutesDueForSession(
    { startedAtMs: t0, billedMinutes: 1 },
    t0 + 60_001
  ),
  1
);
assert.equal(
  minutesDueForSession(
    { startedAtMs: t0, billedMinutes: 1 },
    t0 + 185_000
  ),
  3
);
assert.equal(
  minutesDueForSession(
    { startedAtMs: t0, billedMinutes: 4 },
    t0 + 185_000
  ),
  0
);

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);

// Metering must not bail out when the caller socket is disconnected during the
// reconnect grace period.
assert.doesNotMatch(
  serverSource,
  /Skipping metering: caller socket not connected/
);
assert.match(serverSource, /minutesDueForSession\(/);

// Every billing finalization path reconciles from server truth, not only the
// optional client /api/wallet/call-end request.
const billingSessionsSource = fs.readFileSync(
  new URL('../services/calls/billing_sessions.js', import.meta.url),
  'utf8'
);
const finalizeStart = billingSessionsSource.indexOf(
  'function finalizeBillingSession(key'
);
const finalizeEnd = billingSessionsSource.indexOf(
  '\n  return {',
  finalizeStart
);
assert.ok(finalizeStart > 0 && finalizeEnd > finalizeStart);
const finalizeBlock = billingSessionsSource.slice(finalizeStart, finalizeEnd);
assert.match(
  finalizeBlock,
  /closeAssociatedCalleeSockets\(key/,
  'finalize closes linked/pending callee sockets'
);
assert.match(
  finalizeBlock,
  /finalizeCallBilling\(\{/,
  'finalize reconciles billing through finalizeCallBilling'
);
assert.match(
  serverSource,
  /createCallBillingSessions\(\{[\s\S]{0,300}finalizeCallBilling,/,
  'server wires call billing session registry'
);
assert.ok(
  /const pending = pendingCalleeSockets\.get\(sessionKey\)[\s\S]{0,900}pending\.start\(\)/.test(
    serverSource
  ),
  'caller billing session starts a waiting callee translation'
);
assert.match(
  serverSource,
  /pendingCalleeSockets\.set\(sessionKey,\s*\{\s*ws:\s*clientWs,\s*start:/,
  'callee waits for caller billing session before starting upstream translation'
);
assert.match(
  billingSessionsSource,
  /function closeAssociatedCalleeSockets\(key/,
  'callee cleanup helper exists'
);

console.log('billing hardening checks passed');
