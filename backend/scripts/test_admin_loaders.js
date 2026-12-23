import assert from 'node:assert/strict';
import { createAdminLoaders } from '../services/admin/loaders.js';

function doc(id, data) {
  return { id, data: () => ({ ...data }) };
}

function makeDb(collections, limits) {
  return {
    collection(name) {
      return {
        limit(count) {
          limits.push([name, count]);
          return {
            async get() {
              return { docs: (collections[name] || []).map(([id, data]) => doc(id, data)) };
            },
          };
        },
      };
    },
  };
}

{
  const none = createAdminLoaders({ getFirestore: () => null });
  assert.deepEqual(await none.loadAdminFeedback(), []);
  assert.deepEqual(await none.loadAdminReports(), []);
}

{
  const limits = [];
  const db = makeDb(
    {
      feedback: [
        [
          'f1',
          {
            phoneNumber: '+8801712345678',
            createdAt: '2026-01-01T00:00:00.000Z',
            message: 'old',
          },
        ],
        [
          'f2',
          {
            phoneNumber: '123',
            createdAt: {
              toDate: () => ({
                toISOString: () => '2026-01-03T00:00:00.000Z',
              }),
            },
            message: 'new',
          },
        ],
        ['f3', { createdAt: null, message: 'unknown' }],
      ],
      reports: [
        ['r1', { createdAt: '2026-01-01T00:00:00.000Z', status: 'open' }],
        [
          'r2',
          {
            createdAt: '2026-01-02T00:00:00.000Z',
            timestamp: '2026-01-04T00:00:00.000Z',
            status: 'reviewed',
          },
        ],
        [
          'r3',
          {
            timestamp: {
              toDate: () => ({
                toISOString: () => '2026-01-03T00:00:00.000Z',
              }),
            },
          },
        ],
      ],
    },
    limits
  );
  const loaders = createAdminLoaders({ getFirestore: () => db });

  const feedback = await loaders.loadAdminFeedback(500);
  assert.deepEqual(limits[0], ['feedback', 500]);
  assert.deepEqual(
    feedback.map((row) => row.id),
    ['f2', 'f1', 'f3']
  );
  assert.equal(feedback[0].phoneMasked, '');
  assert.equal(feedback[1].phoneMasked, '••••5678');
  assert.equal(feedback[2].createdAt, '');
  assert.equal(feedback[0].message, 'new');

  const reports = await loaders.loadAdminReports(300);
  assert.deepEqual(limits[1], ['reports', 300]);
  assert.deepEqual(
    reports.map((row) => row.id),
    ['r2', 'r3', 'r1']
  );
  assert.equal(reports[0].timestamp, '2026-01-04T00:00:00.000Z');
  assert.equal(reports[1].timestamp, '2026-01-03T00:00:00.000Z');
  assert.equal(reports[2].timestamp, '2026-01-01T00:00:00.000Z');
}

console.log('admin loaders checks passed');
