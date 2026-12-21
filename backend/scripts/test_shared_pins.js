/**
 * Guards Firestore-backed shared per-call provider pins.
 *
 * Uses an in-memory fake Firestore with runTransaction (t.get/t.set/t.update),
 * batched deletes and where/limit/get queries; no network or credentials.
 *
 * Run: node scripts/test_shared_pins.js
 */
import assert from 'node:assert/strict';

import { PIN_TTL_MS } from '../services/translation/pinning.js';
import {
  CALL_PIN_COLLECTION,
  clearSharedCallProviderPin,
  getSharedCallProviderPin,
  reserveSharedCallProviderPin,
  sweepSharedCallProviderPins,
} from '../services/translation/shared_pin.js';

function createFakeDb() {
  const collections = new Map();
  const queries = [];
  const mapFor = (name) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  };

  const makeRef = (name, id) => ({
    id,
    path: `${name}/${id}`,
    async get() {
      const data = mapFor(name).get(id);
      return {
        exists: data !== undefined,
        data: () => (data === undefined ? undefined : { ...data }),
      };
    },
    async set(value, options = {}) {
      const map = mapFor(name);
      const previous = options.merge ? map.get(id) || {} : {};
      map.set(id, { ...previous, ...value });
    },
    async update(value) {
      const map = mapFor(name);
      const previous = map.get(id);
      if (previous === undefined) {
        throw new Error(`No document to update: ${name}/${id}`);
      }
      map.set(id, { ...previous, ...value });
    },
    async delete() {
      mapFor(name).delete(id);
    },
  });

  let transactionTail = Promise.resolve();
  const db = {
    collections,
    queries,
    // Serializes transaction callbacks through a promise tail. This models
    // first-writer-wins ordering, not Firestore's conflict-retry path.
    collection(name) {
      return {
        doc(id) {
          return makeRef(name, String(id));
        },
        where(field, op, value) {
          const query = {
            collection: name,
            filters: [{ field, op, value }],
            limitValue: null,
          };
          return {
            limit(n) {
              query.limitValue = n;
              return this;
            },
            async get() {
              queries.push({
                collection: query.collection,
                filters: query.filters.map((filter) => ({ ...filter })),
                limit: query.limitValue,
              });
              let entries = [...mapFor(name).entries()];
              for (const filter of query.filters) {
                entries = entries.filter(([, data]) => {
                  if (filter.op === '<=') {
                    return Number(data?.[filter.field]) <= filter.value;
                  }
                  if (filter.op === '==') {
                    return data?.[filter.field] === filter.value;
                  }
                  return false;
                });
              }
              if (query.limitValue != null) {
                entries = entries.slice(0, query.limitValue);
              }
              return {
                docs: entries.map(([id, data]) => ({
                  id,
                  ref: makeRef(name, id),
                  data: () => ({ ...data }),
                })),
              };
            },
          };
        },
      };
    },
    runTransaction(fn) {
      const run = transactionTail.then(async () => {
        const writes = [];
        const transaction = {
          async get(ref) {
            return ref.get();
          },
          set(ref, value, options) {
            writes.push(() => ref.set(value, options));
          },
          update(ref, value) {
            writes.push(() => ref.update(value));
          },
          delete(ref) {
            writes.push(() => ref.delete());
          },
        };
        const result = await fn(transaction);
        for (const write of writes) await write();
        return result;
      });
      transactionTail = run.then(
        () => {},
        () => {}
      );
      return run;
    },
    batch() {
      const operations = [];
      return {
        delete(ref) {
          operations.push(ref);
        },
        async commit() {
          for (const ref of operations) await ref.delete();
        },
      };
    },
    docData(name, id) {
      const data = collections.get(name)?.get(String(id));
      return data === undefined ? null : { ...data };
    },
    seed(name, id, value) {
      mapFor(name).set(String(id), { ...value });
    },
    count(name) {
      return collections.get(name)?.size || 0;
    },
  };
  return db;
}

async function captureWarnings(run) {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => {
    warnings.push(args.map(String).join(' '));
  };
  try {
    const result = await run();
    return { result, warnings };
  } finally {
    console.warn = originalWarn;
  }
}

const pinData = (db, callId) => db.docData(CALL_PIN_COLLECTION, callId);
const t0 = 1_000_000;

assert.equal(CALL_PIN_COLLECTION, 'call_provider_pins');
assert.equal(PIN_TTL_MS, 2 * 60 * 60 * 1000);

// --- Invalid inputs ---
{
  const db = createFakeDb();
  assert.equal(await reserveSharedCallProviderPin(db, '', 'gemini', t0), null);
  assert.equal(
    await reserveSharedCallProviderPin(db, '   ', 'gemini', t0),
    null
  );
  assert.equal(
    await reserveSharedCallProviderPin(db, null, 'gemini', t0),
    null
  );
  assert.equal(
    await reserveSharedCallProviderPin(db, 'call-x', '   ', t0),
    null
  );
  assert.equal(await reserveSharedCallProviderPin(db, 'call-x', null, t0), null);
  assert.equal(db.count(CALL_PIN_COLLECTION), 0);

  assert.equal(await getSharedCallProviderPin(db, '', t0), null);
  assert.equal(await getSharedCallProviderPin(db, '   ', t0), null);
  assert.equal(await getSharedCallProviderPin(db, null, t0), null);
  assert.equal(await getSharedCallProviderPin(db, 'missing', t0), null);
  assert.equal(await getSharedCallProviderPin(null, 'missing', t0), null);

  // Invalid stored provider ids are deleted on read instead of lingering.
  db.seed(CALL_PIN_COLLECTION, 'invalid-provider', {
    providerId: '   ',
    createdAtMs: t0,
    expiresAtMs: t0 + PIN_TTL_MS,
  });
  assert.equal(await getSharedCallProviderPin(db, 'invalid-provider', t0), null);
  assert.equal(pinData(db, 'invalid-provider'), null);

  assert.equal(await clearSharedCallProviderPin(db, '   '), undefined);
  assert.equal(await clearSharedCallProviderPin(db, null), undefined);
  assert.equal(await clearSharedCallProviderPin(null, 'call-x'), undefined);
  assert.equal(db.count(CALL_PIN_COLLECTION), 0);

  assert.equal(await sweepSharedCallProviderPins(null, t0), 0);
  assert.equal(await sweepSharedCallProviderPins(db, t0), 0);
}

// --- Invalid/expired cleanup must not delete a concurrent fresh pin ---
{
  const db = createFakeDb();
  db.seed(CALL_PIN_COLLECTION, 'race-delete', {
    providerId: 'gemini',
    createdAtMs: t0,
    expiresAtMs: t0 + PIN_TTL_MS,
  });
  const racingDb = {
    collection(name) {
      return db.collection(name);
    },
    runTransaction(fn) {
      db.seed(CALL_PIN_COLLECTION, 'race-delete', {
        providerId: 'palabra',
        createdAtMs: t0 + PIN_TTL_MS,
        expiresAtMs: t0 + PIN_TTL_MS * 2,
      });
      return db.runTransaction(fn);
    },
  };
  assert.equal(
    await getSharedCallProviderPin(racingDb, 'race-delete', t0 + PIN_TTL_MS),
    null
  );
  assert.equal(
    pinData(db, 'race-delete').providerId,
    'palabra',
    'cleanup must re-check inside a transaction before deleting'
  );
}

// --- Reserve is first writer wins, normalises ids and slides expiry ---
{
  const db = createFakeDb();
  assert.equal(
    await reserveSharedCallProviderPin(db, '  call-1  ', '  GeMiNi  ', t0),
    'gemini'
  );
  assert.deepEqual(pinData(db, 'call-1'), {
    providerId: 'gemini',
    createdAtMs: t0,
    expiresAtMs: t0 + PIN_TTL_MS,
  });

  const t1 = t0 + PIN_TTL_MS / 2;
  assert.equal(
    await reserveSharedCallProviderPin(db, 'call-1', 'palabra', t1),
    'gemini',
    'a live shared pin must keep its first provider'
  );
  assert.deepEqual(pinData(db, 'call-1'), {
    providerId: 'gemini',
    createdAtMs: t0,
    expiresAtMs: t1 + PIN_TTL_MS,
  });

  const t2 = t1 + 5000;
  assert.equal(
    await getSharedCallProviderPin(db, 'call-1', t2),
    'gemini',
    'get must return the pinned provider'
  );
  assert.deepEqual(pinData(db, 'call-1'), {
    providerId: 'gemini',
    createdAtMs: t0,
    expiresAtMs: t2 + PIN_TTL_MS,
  });

  // Expired pin is deleted on read and returns null.
  assert.equal(
    await getSharedCallProviderPin(db, 'call-1', t2 + PIN_TTL_MS),
    null,
    'expiry boundary (expiresAtMs <= nowMs) must be expired'
  );
  assert.equal(pinData(db, 'call-1'), null);

  // Expired existing doc is overwritten by a later reserve.
  assert.equal(
    await reserveSharedCallProviderPin(db, 'replace-expired', 'gemini', t0),
    'gemini'
  );
  assert.equal(
    await reserveSharedCallProviderPin(
      db,
      'replace-expired',
      'palabra',
      t0 + PIN_TTL_MS
    ),
    'palabra'
  );
  assert.deepEqual(pinData(db, 'replace-expired'), {
    providerId: 'palabra',
    createdAtMs: t0 + PIN_TTL_MS,
    expiresAtMs: t0 + PIN_TTL_MS * 2,
  });
}

// --- Optional provider validator replaces live pins for unregistered ids ---
{
  const db = createFakeDb();
  const known = (id) => ['gemini', 'palabra', 'soniox'].includes(id);
  db.seed(CALL_PIN_COLLECTION, 'legacy-unknown', {
    providerId: 'azure',
    createdAtMs: t0,
    expiresAtMs: t0 + PIN_TTL_MS,
  });
  assert.equal(
    await reserveSharedCallProviderPin(
      db,
      'legacy-unknown',
      'palabra',
      t0 + 1000,
      known
    ),
    'palabra',
    'unregistered live pin must be replaced with the requested provider'
  );
  assert.deepEqual(pinData(db, 'legacy-unknown'), {
    providerId: 'palabra',
    createdAtMs: t0 + 1000,
    expiresAtMs: t0 + 1000 + PIN_TTL_MS,
  });
  assert.equal(
    await reserveSharedCallProviderPin(
      db,
      'legacy-unknown',
      'gemini',
      t0 + 2000,
      known
    ),
    'palabra',
    'registered live pin still keeps the first writer'
  );
  assert.equal(pinData(db, 'legacy-unknown').expiresAtMs, t0 + 2000 + PIN_TTL_MS);
}

// --- Concurrent-style reservations converge on the first provider ---
// The fake runs these sequentially via its transaction tail; this still checks
// that a later reservation sees and preserves the first writer's pin.
{
  const db = createFakeDb();
  const results = await Promise.all([
    reserveSharedCallProviderPin(db, 'race-call', 'gemini', t0),
    reserveSharedCallProviderPin(db, 'race-call', 'palabra', t0 + 1000),
  ]);
  assert.deepEqual(results, ['gemini', 'gemini']);
  assert.equal(pinData(db, 'race-call').providerId, 'gemini');
  assert.equal(
    pinData(db, 'race-call').expiresAtMs,
    t0 + 1000 + PIN_TTL_MS
  );
}

// --- Clear removes the shared pin and is idempotent ---
{
  const db = createFakeDb();
  await reserveSharedCallProviderPin(db, 'clear-me', 'gemini', t0);
  assert.ok(pinData(db, 'clear-me'));
  await clearSharedCallProviderPin(db, 'clear-me');
  assert.equal(pinData(db, 'clear-me'), null);
  await clearSharedCallProviderPin(db, 'clear-me');
  assert.equal(pinData(db, 'clear-me'), null);
}

// --- Sweep deletes only expired docs, respects limit(100) and query shape ---
{
  const db = createFakeDb();
  await reserveSharedCallProviderPin(db, 'sweep-old', 'gemini', t0);
  await reserveSharedCallProviderPin(db, 'sweep-edge', 'palabra', t0);
  await reserveSharedCallProviderPin(db, 'sweep-live', 'gemini', t0 + 5000);
  const now = t0 + PIN_TTL_MS;
  assert.equal(await sweepSharedCallProviderPins(db, now), 2);
  assert.equal(pinData(db, 'sweep-old'), null);
  assert.equal(pinData(db, 'sweep-edge'), null);
  assert.deepEqual(pinData(db, 'sweep-live'), {
    providerId: 'gemini',
    createdAtMs: t0 + 5000,
    expiresAtMs: t0 + 5000 + PIN_TTL_MS,
  });
  assert.deepEqual(db.queries.at(-1), {
    collection: CALL_PIN_COLLECTION,
    filters: [{ field: 'expiresAtMs', op: '<=', value: now }],
    limit: 100,
  });
}
{
  const db = createFakeDb();
  for (let i = 0; i < 105; i += 1) {
    db.seed(CALL_PIN_COLLECTION, `many-${i}`, {
      providerId: 'gemini',
      createdAtMs: t0,
      expiresAtMs: t0 + PIN_TTL_MS,
    });
  }
  const now = t0 + PIN_TTL_MS;
  assert.equal(await sweepSharedCallProviderPins(db, now), 100);
  assert.equal(db.count(CALL_PIN_COLLECTION), 5);
  assert.equal(await sweepSharedCallProviderPins(db, now), 5);
  assert.equal(db.count(CALL_PIN_COLLECTION), 0);
}

// --- Sweep falls back to individual deletes without a batch ---
{
  const base = createFakeDb();
  await reserveSharedCallProviderPin(base, 'no-batch', 'gemini', t0);
  const batchless = {
    collection(name) {
      return base.collection(name);
    },
  };
  assert.equal(
    await sweepSharedCallProviderPins(batchless, t0 + PIN_TTL_MS),
    1
  );
  assert.equal(pinData(base, 'no-batch'), null);
}

// --- Sweep falls back to individual deletes when batch commit fails ---
{
  const base = createFakeDb();
  await reserveSharedCallProviderPin(base, 'batch-fail', 'gemini', t0);
  const failingBatch = {
    collection(name) {
      return base.collection(name);
    },
    batch() {
      return {
        delete() {},
        async commit() {
          throw new Error('batch commit failed');
        },
      };
    },
  };
  const swept = await captureWarnings(() =>
    sweepSharedCallProviderPins(failingBatch, t0 + PIN_TTL_MS)
  );
  assert.equal(swept.result, 1);
  assert.equal(pinData(base, 'batch-fail'), null);
  assert.equal(swept.warnings.length, 1);
  assert.match(swept.warnings[0], /batch-delete expired shared provider pins/i);
}

// --- Firestore errors never throw and log sanitized warnings ---
{
  const failingRead = {
    collection() {
      return {
        doc() {
          return {
            async get() {
              throw new Error(`read boom\nforged ${'z'.repeat(200)}`);
            },
          };
        },
      };
    },
  };
  const read = await captureWarnings(() =>
    getSharedCallProviderPin(failingRead, 'call-1', t0)
  );
  assert.equal(read.result, null);
  assert.equal(read.warnings.length, 1);
  assert.equal(/[\r\n]/.test(read.warnings[0]), false);
  assert.ok(read.warnings[0].includes('read boom forged'));
  assert.equal(read.warnings[0].includes('z'.repeat(125)), false);
}
{
  const failingSlide = {
    collection() {
      return {
        doc() {
          return {
            async get() {
              return {
                exists: true,
                data: () => ({
                  providerId: 'gemini',
                  createdAtMs: t0,
                  expiresAtMs: t0 + PIN_TTL_MS,
                }),
              };
            },
            async set() {
              throw new Error('slide write failed');
            },
            async delete() {},
          };
        },
      };
    },
  };
  const slide = await captureWarnings(() =>
    getSharedCallProviderPin(failingSlide, 'call-1', t0 + 1000)
  );
  assert.equal(slide.result, 'gemini');
  assert.equal(slide.warnings.length, 1);
  assert.match(slide.warnings[0], /refresh shared provider pin/i);
}
{
  const failingReserve = {
    collection() {
      return { doc: () => ({}) };
    },
    async runTransaction() {
      throw new Error(`reserve boom\nforged ${'q'.repeat(200)}`);
    },
  };
  const reserved = await captureWarnings(() =>
    reserveSharedCallProviderPin(failingReserve, ' call-2 ', '  PaLaBrA  ', t0)
  );
  assert.equal(reserved.result, 'palabra');
  assert.equal(reserved.warnings.length, 1);
  assert.equal(/[\r\n]/.test(reserved.warnings[0]), false);
  assert.ok(reserved.warnings[0].includes('reserve boom forged'));
  assert.equal(reserved.warnings[0].includes('q'.repeat(125)), false);

  const noFirestore = await reserveSharedCallProviderPin(
    null,
    'call-2',
    '  SONIOX ',
    t0
  );
  assert.equal(noFirestore, 'soniox');
}
{
  const failingClear = {
    collection() {
      return {
        doc() {
          return {
            async delete() {
              throw new Error('clear boom\nforged');
            },
          };
        },
      };
    },
  };
  const cleared = await captureWarnings(() =>
    clearSharedCallProviderPin(failingClear, 'call-1')
  );
  assert.equal(cleared.result, undefined);
  assert.equal(cleared.warnings.length, 1);
  assert.equal(/[\r\n]/.test(cleared.warnings[0]), false);
  assert.ok(cleared.warnings[0].includes('clear boom forged'));
}
{
  const failingSweep = {
    collection() {
      return {
        where() {
          return {
            limit() {
              return {
                async get() {
                  throw new Error('sweep boom\nforged');
                },
              };
            },
          };
        },
      };
    },
  };
  const swept = await captureWarnings(() =>
    sweepSharedCallProviderPins(failingSweep, t0)
  );
  assert.equal(swept.result, 0);
  assert.equal(swept.warnings.length, 1);
  assert.equal(/[\r\n]/.test(swept.warnings[0]), false);
  assert.ok(swept.warnings[0].includes('sweep boom forged'));
}

console.log(
  'OK: shared provider pins verified — first-wins reserve, sliding TTL, ' +
    'expiry/clear, bounded sweep, normalization and safe error fallbacks.'
);
