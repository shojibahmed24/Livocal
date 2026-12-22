import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isMuteActive } from '../services/mute_status.js';

const now = 1_800_000_000_000;
assert.equal(isMuteActive(null, now), false);
assert.equal(isMuteActive({ muted: false }, now), false);
assert.equal(isMuteActive({ muted: true, untilMs: 0 }, now), true);
assert.equal(isMuteActive({ muted: true, untilMs: now + 1000 }, now), true);
assert.equal(isMuteActive({ muted: true, untilMs: now - 1 }, now), false);
assert.equal(isMuteActive({ muted: true, untilMs: '0' }, now), true);

const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const reconcile = fs.readFileSync(
  new URL('../services/billing/reconcile_call.js', import.meta.url),
  'utf8'
);
const summaryStart = server.lastIndexOf("'/api/call/summary'");
const summaryEnd = server.indexOf('const ReviewSchema', summaryStart);
const summaryRoute = server.slice(summaryStart, summaryEnd);
assert.ok(
  summaryRoute.includes("collection('call_summaries')") &&
    summaryRoute.includes("if (!summarySnap.exists)") &&
    summaryRoute.includes('AbortSignal.timeout(25000)'),
  'call summary fails closed and has upstream timeout'
);
assert.ok(
  server.includes('verifiedMessageContent') &&
    !server.includes("String(messageContent || 'Sent a message')"),
  'chat push notification uses stored message content'
);
assert.ok(
  /translationStartedAt:\s*FieldValue\.serverTimestamp\(\)[\s\S]{0,160}translationEnabled:\s*true[\s\S]{0,80}isTranslatedCall:\s*true/.test(
    server
  ),
  'relay stamps billing truth on calls at translation start'
);
assert.ok(
  !reconcile.includes('callData?.connectedAt') &&
    /Boolean\(callData\?\.translationStartedAt\)/.test(reconcile),
  'billing ignores client connectedAt/translation flags without server start'
);
assert.ok(
  server.includes('isMuteActive(muteDoc.data())'),
  'notify routes honor mute expiry'
);
assert.ok(
  /String\(data\.userId \|\| ''\) !== statusOwner/.test(server) &&
    /const fresh =/.test(server) &&
    /if \(!fresh \|\|/.test(server),
  'private status file route binds path owner and enforces 24h freshness'
);
const invoiceDart = fs.readFileSync(
  new URL('../../lib/features/freelancer/services/invoice_service.dart', import.meta.url),
  'utf8'
);
assert.ok(
  invoiceDart.includes("'ownerUid': invoice.ownerUid"),
  'public invoice Firestore fallback includes ownerUid'
);

console.log('backend guardrail checks passed');
