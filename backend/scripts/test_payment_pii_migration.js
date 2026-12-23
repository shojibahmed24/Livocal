import assert from 'node:assert/strict';
import { createPaymentPiiMigration } from '../services/account/payment_pii_migration.js';

const fixedNow = () => new Date('2026-01-02T03:04:05.000Z');
const fieldValue = { delete: () => ({ __delete: true }) };

{
  let called = false;
  const migration = createPaymentPiiMigration({
    getFirestore: () => null,
    fieldValue,
    logger: { log: () => { called = true; }, warn: () => { called = true; } },
  });
  await migration.autoRunPaymentPiiMigrationOnBoot();
  assert.equal(called, false);
}

{
  let logs = [];
  let usersRead = false;
  const firestore = {
    collection(name) {
      if (name === '_system_migrations') {
        return {
          doc(id) {
            assert.equal(id, 'payment_pii_isolation');
            return {
              async get() {
                return {
                  exists: true,
                  data: () => ({
                    completed: true,
                    completedAt: '2026-01-01T00:00:00.000Z',
                  }),
                };
              },
            };
          },
        };
      }
      if (name === 'users') {
        return {
          async get() {
            usersRead = true;
            return { docs: [] };
          },
        };
      }
      throw new Error('unexpected collection');
    },
  };
  const migration = createPaymentPiiMigration({
    getFirestore: () => firestore,
    fieldValue,
    logger: { log: (m) => logs.push(m), warn: () => {} },
    now: fixedNow,
  });
  await migration.autoRunPaymentPiiMigrationOnBoot();
  assert.equal(usersRead, false);
  assert.ok(logs[0].includes('already completed on 2026-01-01T00:00:00.000Z'));
}

{
  const logs = [];
  const batchOps = [];
  let commitCount = 0;
  let migrationSet = null;
  const users = [
    {
      id: 'u1',
      data: {
        binancePayId: '  pay-id ',
        cryptoUsdtTrc20: '',
        bkashNumber: ' 01711111111 ',
        extra: 'keep',
      },
      ref: {
        path: 'users/u1',
        collection(sub) {
          assert.equal(sub, 'wallet');
          return {
            doc(id) {
              assert.equal(id, 'payment_settings');
              return { path: 'users/u1/wallet/payment_settings' };
            },
          };
        },
      },
    },
    {
      id: 'u2',
      data: { displayName: 'No payment fields' },
      ref: { path: 'users/u2' },
    },
  ];
  const migrationDoc = {
    path: '_system_migrations/payment_pii_isolation',
    async get() {
      return { exists: false, data: () => null };
    },
    async set(data, options) {
      migrationSet = { data, options };
    },
  };
  const firestore = {
    collection(name) {
      if (name === '_system_migrations') {
        return { doc: () => migrationDoc };
      }
      if (name === 'users') {
        return {
          async get() {
            return {
              docs: users.map((row) => ({
                id: row.id,
                data: () => ({ ...row.data }),
                ref: row.ref,
              })),
            };
          },
        };
      }
      throw new Error('unexpected collection');
    },
    batch() {
      const ops = [];
      return {
        set(ref, data, options) {
          ops.push({ op: 'set', ref, data: { ...data }, options });
          batchOps.push({ op: 'set', ref, data: { ...data }, options });
        },
        update(ref, data) {
          ops.push({ op: 'update', ref, data: { ...data } });
          batchOps.push({ op: 'update', ref, data: { ...data } });
        },
        async commit() {
          commitCount += 1;
          assert.equal(ops.length, 2);
        },
      };
    },
  };
  const migration = createPaymentPiiMigration({
    getFirestore: () => firestore,
    fieldValue,
    logger: { log: (m) => logs.push(m), warn: () => {} },
    now: fixedNow,
  });
  await migration.autoRunPaymentPiiMigrationOnBoot();
  assert.equal(commitCount, 1);
  assert.equal(batchOps.length, 2);
  assert.equal(batchOps[0].op, 'set');
  assert.equal(batchOps[0].ref.path, 'users/u1/wallet/payment_settings');
  assert.equal(batchOps[0].options.merge, true);
  assert.deepEqual(batchOps[0].data, {
    binancePayId: 'pay-id',
    bkashNumber: '01711111111',
    updatedAt: '2026-01-02T03:04:05.000Z',
    migratedFromUserDoc: true,
  });
  assert.equal(batchOps[1].op, 'update');
  assert.equal(batchOps[1].ref.path, 'users/u1');
  assert.deepEqual(batchOps[1].data, {
    binancePayId: { __delete: true },
    cryptoUsdtTrc20: { __delete: true },
    bkashNumber: { __delete: true },
  });
  // Only fields present on the legacy document are deleted; absent fields stay absent.
  assert.equal('nagadNumber' in batchOps[1].data, false);
  assert.equal(migrationSet.data.completed, true);
  assert.equal(migrationSet.data.scannedUsers, 2);
  assert.equal(migrationSet.data.migratedUsers, 1);
  assert.equal(migrationSet.data.scrubbedUsers, 1);
  assert.equal(migrationSet.data.triggeredBy, 'server_boot');
  assert.equal(migrationSet.options.merge, true);
  assert.ok(logs.some((line) => line.includes('Scanned: 2, Migrated: 1, Scrubbed: 1')));
}

{
  const warnings = [];
  const migration = createPaymentPiiMigration({
    getFirestore: () => ({
      collection() {
        return {
          doc() {
            return {
              async get() {
                throw new Error('offline');
              },
            };
          },
        };
      },
    }),
    fieldValue,
    logger: { log: () => {}, warn: (...args) => warnings.push(args) },
    now: fixedNow,
  });
  await migration.autoRunPaymentPiiMigrationOnBoot();
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][1], 'offline');
}

console.log('payment PII migration checks passed');
