import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canReviewCompletedCall } from '../services/review_eligibility.js';

const base = {
  callerId: 'u1',
  calleeId: 'u2',
  isTranslatedCall: true,
  totalMinutesBilled: 2,
  totalDurationSeconds: 125,
  endedAt: '2026-01-01T00:00:00.000Z',
};
assert.equal(
  canReviewCompletedCall({ summary: base, reviewerUid: 'u1', targetUid: 'u2' }),
  true
);
assert.equal(
  canReviewCompletedCall({ summary: base, reviewerUid: 'u2', targetUid: 'u1' }),
  true
);
assert.equal(
  canReviewCompletedCall({ summary: base, reviewerUid: 'u1', targetUid: 'u1' }),
  false
);
assert.equal(
  canReviewCompletedCall({ summary: base, reviewerUid: 'u3', targetUid: 'u2' }),
  false
);
assert.equal(
  canReviewCompletedCall({
    summary: { ...base, isTranslatedCall: false },
    reviewerUid: 'u1',
    targetUid: 'u2',
  }),
  false
);
assert.equal(
  canReviewCompletedCall({
    summary: { ...base, totalMinutesBilled: 0 },
    reviewerUid: 'u1',
    targetUid: 'u2',
  }),
  false
);
assert.equal(
  canReviewCompletedCall({
    summary: { ...base, totalDurationSeconds: 0 },
    reviewerUid: 'u1',
    targetUid: 'u2',
  }),
  false
);
assert.equal(
  canReviewCompletedCall({
    summary: { ...base, endedAt: '' },
    reviewerUid: 'u1',
    targetUid: 'u2',
  }),
  false
);
assert.equal(
  canReviewCompletedCall({ summary: null, reviewerUid: 'u1', targetUid: 'u2' }),
  false
);

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const start = serverSource.lastIndexOf("'/api/call/review'");
const end = serverSource.indexOf('app.post(', start + 10);
const route = serverSource.slice(start, end);
assert.ok(
  route.includes("collection('call_summaries')") &&
    route.includes('canReviewCompletedCall(') &&
    !route.includes("collection('calls')"),
  'review eligibility is based on server-written call summary only'
);

console.log('review eligibility checks passed');
