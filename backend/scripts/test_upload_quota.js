import assert from 'node:assert/strict';
import { createUploadQuotaGuard } from '../services/http/upload_quota.js';

function makeRes() {
  return {
    statusCode: 0,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

let current = new Date('2026-01-02T10:00:00.000Z');
const { uploadQuotaGuard, usageMap } = createUploadQuotaGuard({
  limit: 2,
  now: () => current,
});

{
  let nextCalls = 0;
  const res = makeRes();
  const result = uploadQuotaGuard({}, res, () => {
    nextCalls += 1;
  });
  assert.equal(result, res);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'unauthorized' });
  assert.equal(nextCalls, 0);
}

{
  let nextCalls = 0;
  uploadQuotaGuard({ user: { uid: 'u1' } }, makeRes(), () => {
    nextCalls += 1;
  });
  uploadQuotaGuard({ user: { uid: 'u1' } }, makeRes(), () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 2);
  assert.deepEqual(usageMap.get('u1'), { day: '2026-01-02', count: 2 });

  const blockedRes = makeRes();
  uploadQuotaGuard({ user: { uid: 'u1' } }, blockedRes, () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 2);
  assert.equal(blockedRes.statusCode, 429);
  assert.deepEqual(blockedRes.body, {
    error: 'UPLOAD_QUOTA_EXCEEDED',
    message: 'Daily upload limit reached. Try again tomorrow.',
  });

  uploadQuotaGuard({ user: { uid: 'u2' } }, makeRes(), () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 3);
  assert.deepEqual(usageMap.get('u2'), { day: '2026-01-02', count: 1 });

  current = new Date('2026-01-03T00:00:00.000Z');
  uploadQuotaGuard({ user: { uid: 'u1' } }, makeRes(), () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 4);
  assert.deepEqual(usageMap.get('u1'), { day: '2026-01-03', count: 1 });
}

console.log('upload quota guard checks passed');
