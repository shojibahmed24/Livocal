import assert from 'node:assert/strict';
import { hasForbiddenInputKey } from '../services/http/input_guard.js';
import {
  buyerRescheduleErrorKey,
  dateIso,
  dateValue,
  maskAdminPhone,
} from '../services/buyer/formatting.js';
import { PAID_AI_MODEL, paidOpenRouterModel } from '../services/ai/models.js';

assert.equal(hasForbiddenInputKey({ safe: 1 }), false);
assert.equal(hasForbiddenInputKey({ nested: [{ ok: true }] }), false);
assert.equal(hasForbiddenInputKey(JSON.parse('{"__proto__":{"polluted":true}}')), true);
assert.equal(hasForbiddenInputKey({ a: { constructor: 1 } }), true);
assert.equal(hasForbiddenInputKey([{ prototype: 1 }]), true);
assert.equal(hasForbiddenInputKey(null), false);
assert.equal(hasForbiddenInputKey('string'), false);

assert.equal(dateValue(null), 0);
assert.equal(dateValue({ toMillis: () => 12345 }), 12345);
assert.equal(dateValue('2026-01-02T03:04:05.000Z'), Date.parse('2026-01-02T03:04:05.000Z'));
assert.equal(dateValue('not a date'), 0);
assert.equal(dateIso('2026-01-02T03:04:05.000Z'), '2026-01-02T03:04:05.000Z');
assert.equal(dateIso(null), '');
assert.equal(maskAdminPhone(''), '');
assert.equal(maskAdminPhone('+8801712345678'), '••••5678');

assert.equal(buyerRescheduleErrorKey('too_soon'), 'rescheduleTooSoon');
assert.equal(buyerRescheduleErrorKey('slot_taken'), 'slotTaken');
assert.equal(buyerRescheduleErrorKey('unknown'), 'rescheduleInvalidTime');

assert.equal(paidOpenRouterModel(''), PAID_AI_MODEL);
assert.equal(paidOpenRouterModel('  foo/bar:free '), PAID_AI_MODEL);
assert.equal(paidOpenRouterModel(' deepseek/paid '), 'deepseek/paid');

console.log('input guard / formatting / AI model checks passed');
