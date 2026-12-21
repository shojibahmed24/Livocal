import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  clampConnectedAtMs,
  expectedBilledMinutes,
  finalBillingRecordId,
  shouldReconcile,
  sumBilledMinutes,
} from '../services/billing/reconcile.js';
import { finalizeCallBilling } from '../services/billing/reconcile_call.js';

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
assert.match(service, /billingRatesFromPacks/);
assert.match(service, /normalizePacks/);
assert.match(service, /collection\('system_config'\)/);
assert.match(service, /doc\('minute_packs'\)/);
assert.match(service, /firstLedgerRowWithTranslationProvider/);
assert.match(service, /callData\?\.translationProvider/);
assert.match(service, /translationProvider,/);
assert.match(service, /providerCostUsd,/);
assert.match(service, /geminiCostUsd:\s*providerCostUsd/);
assert.doesNotMatch(service, /\*\s*0\.035/);
assert.doesNotMatch(service, /\*\s*20\.0/);
assert.doesNotMatch(service, /\*\s*120\.0/);
assert.doesNotMatch(
  service,
  /callData\?\.providerCostUsd/,
  'client-writable call-doc providerCostUsd must never override pricing'
);

// The relay must record the real translation start and provider, not the client.
assert.match(source, /translationStartedAt:\s*FieldValue\.serverTimestamp\(\)/);
assert.match(source, /translationProvider:\s*providerId/);

function createFakeFirestore() {
  const docs = new Map();
  const docReads = [];

  function collection(path) {
    return {
      doc(id) {
        const fullPath = `${path}/${id}`;
        const ref = {
          id,
          path: fullPath,
          async get() {
            docReads.push(fullPath);
            const data = docs.get(fullPath);
            return { exists: data !== undefined, data: () => data };
          },
          async set(data, options) {
            const previous =
              options?.merge && docs.get(fullPath) ? docs.get(fullPath) : {};
            docs.set(fullPath, { ...previous, ...data });
          },
          collection(sub) {
            return collection(`${fullPath}/${sub}`);
          },
        };
        return ref;
      },
      where(field, op, value) {
        const filters = [{ field, value }];
        const query = {
          where(nextField, nextOp, nextValue) {
            filters.push({ field: nextField, value: nextValue });
            return query;
          },
          async get() {
            const matches = [...docs.entries()].filter(([docPath, data]) => {
              if (!docPath.startsWith(`${path}/`)) return false;
              const rest = docPath.slice(path.length + 1);
              if (rest.includes('/')) return false;
              return filters.every((filter) => data?.[filter.field] === filter.value);
            });
            return {
              docs: matches.map(([docPath, data]) => ({
                id: docPath.split('/').pop(),
                data: () => data,
              })),
            };
          },
        };
        return query;
      },
    };
  }

  return {
    docs,
    docReads,
    collection,
    async runTransaction(fn) {
      const tx = {
        async get(ref) {
          return ref.get();
        },
        set(ref, data, options) {
          const previous =
            options?.merge && docs.get(ref.path) ? docs.get(ref.path) : {};
          docs.set(ref.path, { ...previous, ...data });
        },
        create(ref, data) {
          if (docs.has(ref.path)) {
            const err = new Error('ALREADY_EXISTS');
            err.code = 6;
            throw err;
          }
          docs.set(ref.path, data);
        },
        update(ref, data) {
          docs.set(ref.path, { ...(docs.get(ref.path) || {}), ...data });
        },
      };
      return fn(tx);
    },
  };
}

function seedReconciliationCall(firestore, callId, callFields = {}) {
  firestore.docs.set(`calls/${callId}`, {
    callerId: 'alice',
    calleeId: 'bob',
    translationEnabled: true,
    createdAt: new Date(created).toISOString(),
    translationStartedAt: new Date(now - 65000).toISOString(),
    ...callFields,
  });
  firestore.docs.set('users/alice/wallet/current', {
    balanceMinutes: 10,
    trialMinutes: 0,
    totalMinutesUsed: 0,
  });
  firestore.docs.set(`call_billing_records/${callId}_1`, {
    callId,
    callerId: 'alice',
    durationSeconds: 60,
    minuteIndex: 1,
  });
}

function assertClose(actual, expected, message) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) < 1e-9,
    `${message || 'value'}: expected ${expected}, got ${actual}`
  );
}

const costEnvKeys = [
  'GEMINI_MINUTE_COST_USD',
  'PALABRA_MINUTE_COST_USD',
  'SONIOX_MINUTE_COST_USD',
  'USD_BDT_RATE',
];
const savedCostEnv = Object.fromEntries(
  costEnvKeys.map((key) => [key, process.env[key]])
);
for (const key of costEnvKeys) delete process.env[key];
try {
  // Soniox calls are costed at the Soniox per-minute rate.
  {
    const firestore = createFakeFirestore();
    seedReconciliationCall(firestore, 'call_soniox', {
      translationProvider: 'soniox',
    });
    const result = await finalizeCallBilling({
      firestore,
      callId: 'call_soniox',
      callerUid: 'alice',
      nowMs: now,
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.finalBilledMinutes, 2);
    const summary = firestore.docs.get('call_summaries/call_soniox');
    assert.equal(summary.totalMinutesBilled, 2);
    assert.equal(summary.translationProvider, 'soniox');
    assertClose(summary.providerCostUsd, 0.06, 'Soniox providerCostUsd');
    assert.equal(summary.geminiCostUsd, summary.providerCostUsd);
    assert.equal(summary.retailBdt, 40);
    assertClose(summary.netProfitBdt, 32.8, 'Soniox netProfitBdt');
    const endRecord = firestore.docs.get('call_billing_records/call_soniox_end');
    assert.equal(endRecord.deductedAtEnd, 1);
    assert.equal(endRecord.translationProvider, 'soniox');
    assertClose(endRecord.providerCostUsd, 0.03, 'Soniox end providerCostUsd');
    assert.equal(endRecord.geminiCostUsd, endRecord.providerCostUsd);
    assert.equal(endRecord.retailBdt, 20);
    assertClose(endRecord.costBdt, 3.6, 'Soniox end costBdt');
    assertClose(endRecord.netProfitBdt, 16.4, 'Soniox end netProfitBdt');
  }

  // Palabra calls use the Palabra per-minute rate.
  {
    const firestore = createFakeFirestore();
    seedReconciliationCall(firestore, 'call_palabra', {
      translationProvider: 'palabra',
    });
    const result = await finalizeCallBilling({
      firestore,
      callId: 'call_palabra',
      callerUid: 'alice',
      nowMs: now,
    });
    assert.equal(result.status, 200);
    const summary = firestore.docs.get('call_summaries/call_palabra');
    assert.equal(summary.translationProvider, 'palabra');
    assertClose(summary.providerCostUsd, 0.16, 'Palabra providerCostUsd');
    assert.equal(summary.geminiCostUsd, summary.providerCostUsd);
    assertClose(summary.netProfitBdt, 20.8, 'Palabra netProfitBdt');
    const endRecord = firestore.docs.get('call_billing_records/call_palabra_end');
    assert.equal(endRecord.translationProvider, 'palabra');
    assertClose(endRecord.providerCostUsd, 0.08, 'Palabra end providerCostUsd');
    assert.equal(endRecord.geminiCostUsd, endRecord.providerCostUsd);
    assert.equal(endRecord.retailBdt, 20);
    assertClose(endRecord.costBdt, 9.6, 'Palabra end costBdt');
    assertClose(endRecord.netProfitBdt, 10.4, 'Palabra end netProfitBdt');
  }

  // Legacy calls without a provider default to Gemini pricing.
  {
    const firestore = createFakeFirestore();
    seedReconciliationCall(firestore, 'call_legacy');
    const result = await finalizeCallBilling({
      firestore,
      callId: 'call_legacy',
      callerUid: 'alice',
      nowMs: now,
    });
    assert.equal(result.status, 200);
    const summary = firestore.docs.get('call_summaries/call_legacy');
    assert.equal(summary.translationProvider, 'gemini');
    assertClose(summary.providerCostUsd, 0.07, 'legacy Gemini providerCostUsd');
    assert.equal(summary.geminiCostUsd, summary.providerCostUsd);
    assertClose(summary.netProfitBdt, 31.6, 'legacy Gemini netProfitBdt');
    const endRecord = firestore.docs.get('call_billing_records/call_legacy_end');
    assert.equal(endRecord.translationProvider, 'gemini');
    assertClose(endRecord.providerCostUsd, 0.035, 'legacy end providerCostUsd');
    assert.equal(endRecord.geminiCostUsd, endRecord.providerCostUsd);
    assert.equal(endRecord.retailBdt, 20);
    assertClose(endRecord.costBdt, 4.2, 'legacy end costBdt');
    assertClose(endRecord.netProfitBdt, 15.8, 'legacy end netProfitBdt');
  }

  // A client-writable call-doc providerCostUsd must be ignored; env overrides
  // are the only pricing tuning path and apply per provider.
  {
    process.env.SONIOX_MINUTE_COST_USD = '0.05';
    try {
      const firestore = createFakeFirestore();
      seedReconciliationCall(firestore, 'call_env_override', {
        translationProvider: 'soniox',
        providerCostUsd: 0,
      });
      await finalizeCallBilling({
        firestore,
        callId: 'call_env_override',
        callerUid: 'alice',
        nowMs: now,
      });
      const summary = firestore.docs.get('call_summaries/call_env_override');
      assert.equal(summary.translationProvider, 'soniox');
      assertClose(summary.providerCostUsd, 0.1, 'env Soniox providerCostUsd');
      assert.equal(summary.geminiCostUsd, summary.providerCostUsd);
      assert.equal(summary.retailBdt, 40);
      assertClose(summary.netProfitBdt, 28, 'env Soniox netProfitBdt');
      const endRecord = firestore.docs.get(
        'call_billing_records/call_env_override_end'
      );
      assert.equal(endRecord.translationProvider, 'soniox');
      assertClose(endRecord.providerCostUsd, 0.05, 'env Soniox end providerCostUsd');
      assert.equal(endRecord.geminiCostUsd, endRecord.providerCostUsd);
      assert.equal(endRecord.retailBdt, 20);
      assertClose(endRecord.costBdt, 6, 'env Soniox end costBdt');
      assertClose(endRecord.netProfitBdt, 14, 'env Soniox end netProfitBdt');
    } finally {
      delete process.env.SONIOX_MINUTE_COST_USD;
    }
  }
  {
    process.env.PALABRA_MINUTE_COST_USD = '-0.25';
    try {
      const firestore = createFakeFirestore();
      seedReconciliationCall(firestore, 'call_invalid_env_cost', {
        translationProvider: 'palabra',
        providerCostUsd: 'not-a-number',
      });
      await finalizeCallBilling({
        firestore,
        callId: 'call_invalid_env_cost',
        callerUid: 'alice',
        nowMs: now,
      });
      const summary = firestore.docs.get('call_summaries/call_invalid_env_cost');
      assert.equal(summary.translationProvider, 'palabra');
      assertClose(summary.providerCostUsd, 0.16, 'fallback Palabra providerCostUsd');
      assert.equal(summary.geminiCostUsd, summary.providerCostUsd);
      assertClose(summary.netProfitBdt, 20.8, 'fallback Palabra netProfitBdt');
      const endRecord = firestore.docs.get(
        'call_billing_records/call_invalid_env_cost_end'
      );
      assert.equal(endRecord.translationProvider, 'palabra');
      assertClose(endRecord.providerCostUsd, 0.08, 'fallback Palabra end providerCostUsd');
      assert.equal(endRecord.geminiCostUsd, endRecord.providerCostUsd);
      assert.equal(endRecord.retailBdt, 20);
      assertClose(endRecord.costBdt, 9.6, 'fallback Palabra end costBdt');
      assertClose(endRecord.netProfitBdt, 10.4, 'fallback Palabra end netProfitBdt');
    } finally {
      delete process.env.PALABRA_MINUTE_COST_USD;
    }
  }

  // Custom minute packs and USD_BDT_RATE drive both the end ledger row and
  // the call summary.
  {
    process.env.USD_BDT_RATE = '100';
    try {
      const firestore = createFakeFirestore();
      firestore.docs.set('system_config/minute_packs', {
        packs: {
          starter_60: { baseMinutes: 60, priceBdt: 1800, priceUsdt: 15 },
        },
      });
      seedReconciliationCall(firestore, 'call_custom_rates', {
        translationProvider: 'soniox',
      });
      const result = await finalizeCallBilling({
        firestore,
        callId: 'call_custom_rates',
        callerUid: 'alice',
        nowMs: now,
      });
      assert.equal(result.status, 200);
      assert.equal(result.body.finalBilledMinutes, 2);
      const summary = firestore.docs.get('call_summaries/call_custom_rates');
      assert.equal(summary.totalMinutesBilled, 2);
      assert.equal(summary.translationProvider, 'soniox');
      assertClose(summary.providerCostUsd, 0.06, 'custom summary providerCostUsd');
      assert.equal(summary.retailBdt, 60);
      assertClose(summary.netProfitBdt, 54, 'custom summary netProfitBdt');
      const endRecord = firestore.docs.get(
        'call_billing_records/call_custom_rates_end'
      );
      assert.equal(endRecord.deductedAtEnd, 1);
      assertClose(endRecord.providerCostUsd, 0.03, 'custom end providerCostUsd');
      assert.equal(endRecord.retailBdt, 30);
      assertClose(endRecord.costBdt, 3, 'custom end costBdt');
      assertClose(endRecord.netProfitBdt, 27, 'custom end netProfitBdt');
    } finally {
      delete process.env.USD_BDT_RATE;
    }
  }

  // Direct-voice calls carry no billing ledger rows and must skip the pack
  // lookup entirely; their summary keeps zero retail/cost.
  {
    const firestore = createFakeFirestore();
    seedReconciliationCall(firestore, 'call_direct_voice', {
      translationEnabled: false,
      isTranslatedCall: false,
    });
    const result = await finalizeCallBilling({
      firestore,
      callId: 'call_direct_voice',
      callerUid: 'alice',
      nowMs: now,
    });
    assert.equal(result.status, 200);
    assert.equal(
      firestore.docReads.filter((p) => p === 'system_config/minute_packs').length,
      0,
      'non-translated calls must skip minute_packs lookup'
    );
    const summary = firestore.docs.get('call_summaries/call_direct_voice');
    assert.equal(summary.isTranslatedCall, false);
    assert.equal(summary.providerCostUsd, 0);
    assert.equal(summary.retailBdt, 0);
    assert.equal(summary.netProfitBdt, 0);
  }

  // When the call doc lacks translationProvider, fall back to the first ledger
  // row that recorded one.
  {
    const firestore = createFakeFirestore();
    seedReconciliationCall(firestore, 'call_ledger_provider');
    const firstRow = firestore.docs.get('call_billing_records/call_ledger_provider_1');
    firestore.docs.set('call_billing_records/call_ledger_provider_1', {
      ...firstRow,
      translationProvider: 'palabra',
      providerCostUsd: 0.08,
      geminiCostUsd: 0.08,
    });
    const result = await finalizeCallBilling({
      firestore,
      callId: 'call_ledger_provider',
      callerUid: 'alice',
      nowMs: now,
    });
    assert.equal(result.status, 200);
    const summary = firestore.docs.get('call_summaries/call_ledger_provider');
    assert.equal(summary.translationProvider, 'palabra');
    assertClose(summary.providerCostUsd, 0.16, 'ledger fallback providerCostUsd');
    assert.equal(summary.geminiCostUsd, summary.providerCostUsd);
    assert.equal(summary.retailBdt, 40);
    assertClose(summary.netProfitBdt, 20.8, 'ledger fallback netProfitBdt');
    const endRecord = firestore.docs.get(
      'call_billing_records/call_ledger_provider_end'
    );
    assert.equal(endRecord.translationProvider, 'palabra');
    assertClose(endRecord.providerCostUsd, 0.08, 'ledger fallback end providerCostUsd');
    assert.equal(endRecord.geminiCostUsd, endRecord.providerCostUsd);
    assert.equal(endRecord.retailBdt, 20);
    assertClose(endRecord.costBdt, 9.6, 'ledger fallback end costBdt');
    assertClose(endRecord.netProfitBdt, 10.4, 'ledger fallback end netProfitBdt');
  }
} finally {
  for (const key of costEnvKeys) {
    if (savedCostEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedCostEnv[key];
  }
}

console.log('Call billing reconciliation checks: PASS');
