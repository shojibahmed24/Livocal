/**
 * Per-provider billing cost accounting checks.
 *
 * Run: node scripts/test_provider_costs.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PROVIDER_COST_DEFAULTS,
  normalizeProviderId,
  providerMinuteCostUsd,
} from '../services/billing/provider_costs.js';
import { buildExport } from '../services/admin/export.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

test('provider cost defaults match the billing contract', () => {
  assert.deepEqual(PROVIDER_COST_DEFAULTS, {
    gemini: 0.035,
    palabra: 0.08,
    soniox: 0.03,
  });
});

test('normalizeProviderId lowercases, trims and whitelists providers', () => {
  assert.equal(normalizeProviderId('gemini'), 'gemini');
  assert.equal(normalizeProviderId(' GEMINI '), 'gemini');
  assert.equal(normalizeProviderId('Palabra'), 'palabra');
  assert.equal(normalizeProviderId(' soniox\n'), 'soniox');
  assert.equal(normalizeProviderId('soniox '), 'soniox');
  assert.equal(normalizeProviderId(''), 'gemini');
  assert.equal(normalizeProviderId('   '), 'gemini');
  assert.equal(normalizeProviderId('azure'), 'gemini');
  assert.equal(normalizeProviderId('unknown'), 'gemini');
  assert.equal(normalizeProviderId(null), 'gemini');
  assert.equal(normalizeProviderId(undefined), 'gemini');
  assert.equal(normalizeProviderId(42), 'gemini');
  assert.equal(normalizeProviderId('toString'), 'gemini');
});

test('providerMinuteCostUsd returns per-provider defaults', () => {
  assert.equal(providerMinuteCostUsd('gemini', {}), 0.035);
  assert.equal(providerMinuteCostUsd('palabra', {}), 0.08);
  assert.equal(providerMinuteCostUsd('soniox', {}), 0.03);
  assert.equal(providerMinuteCostUsd('unknown', {}), 0.035);
});

test('providerMinuteCostUsd honors env overrides per provider', () => {
  const env = {
    GEMINI_MINUTE_COST_USD: '0.05',
    PALABRA_MINUTE_COST_USD: '0.12',
    SONIOX_MINUTE_COST_USD: '0.01',
  };
  assert.equal(providerMinuteCostUsd('gemini', env), 0.05);
  assert.equal(providerMinuteCostUsd('palabra', env), 0.12);
  assert.equal(providerMinuteCostUsd('soniox', env), 0.01);
  assert.equal(providerMinuteCostUsd(' SONIOX ', {}), 0.03);
  assert.equal(providerMinuteCostUsd('unknown', env), 0.05);
  assert.equal(providerMinuteCostUsd('soniox', { SONIOX_MINUTE_COST_USD: 0.07 }), 0.07);
});

test('providerMinuteCostUsd allows zero and rejects invalid env values', () => {
  assert.equal(
    providerMinuteCostUsd('soniox', { SONIOX_MINUTE_COST_USD: '0' }),
    0
  );
  assert.equal(
    providerMinuteCostUsd('soniox', { SONIOX_MINUTE_COST_USD: 0 }),
    0
  );
  for (const bad of ['', '   ', 'abc', '-0.01', 'NaN', 'Infinity', null, undefined]) {
    assert.equal(
      providerMinuteCostUsd('palabra', { PALABRA_MINUTE_COST_USD: bad }),
      0.08,
      `invalid value ${String(bad)} must fall back to default`
    );
  }
  assert.equal(
    providerMinuteCostUsd('gemini', {
      GEMINI_MINUTE_COST_USD: Number.NaN,
    }),
    0.035
  );
});

test('providerMinuteCostUsd reads process.env by default', () => {
  const key = 'SONIOX_MINUTE_COST_USD';
  const previous = process.env[key];
  process.env[key] = '0.09';
  try {
    assert.equal(providerMinuteCostUsd('soniox'), 0.09);
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
});

test('server billing rates, WS provider tracking and ledger writes are wired', () => {
  const server = fs.readFileSync(
    new URL('../server.js', import.meta.url),
    'utf8'
  );
  assert.match(
    server,
    /import \{[^}]*normalizeProviderId[^}]*providerMinuteCostUsd[^}]*\} from '\.\/services\/billing\/provider_costs\.js';/,
    'server must import the provider cost helpers'
  );
  assert.match(
    server,
    /function billingRatesFromPacks\(packs, providerId = 'gemini'\)/
  );
  const ratesStart = server.indexOf('function billingRatesFromPacks(');
  const ratesBlock = server.slice(
    ratesStart,
    server.indexOf('const DEFAULT_LANG_A', ratesStart)
  );
  assert.match(ratesBlock, /normalizeProviderId\(providerId\)/);
  assert.match(ratesBlock, /providerCostUsd/);
  assert.match(ratesBlock, /geminiCostUsd:\s*providerCostUsd/);
  assert.match(ratesBlock, /costBdt:\s*providerCostUsd \* exchangeRate/);

  assert.match(server, /let activeTranslationProviderId = null;/);
  assert.match(
    server,
    /activeTranslationProviderId = normalizeProviderId\(provider\.id\);/
  );
  assert.match(
    server,
    /function cleanup\(code\) \{[\s\S]{0,700}activeTranslationProviderId = null;/
  );

  const readyStart = server.indexOf('async function handleUpstreamReady() {');
  const readyBlock = server.slice(
    readyStart,
    server.indexOf('function sendTranslationFrame(', readyStart)
  );
  assert.ok(readyStart > 0 && readyBlock.length > 0);
  assert.match(
    readyBlock,
    /translationStartedAt:\s*FieldValue\.serverTimestamp\(\),\s*translationProvider:\s*providerId,/
  );
  assert.match(
    readyBlock,
    /billingRatesFromPacks\(await getBillingPacks\(\), providerId\)/
  );
  assert.match(readyBlock, /geminiCostUsd:\s*providerCostUsd/);
  assert.match(readyBlock, /translationProvider,/);
  assert.match(readyBlock, /providerCostUsd,/);

  assert.doesNotMatch(server, /const geminiCostUsd =/);
  assert.ok(
    (server.match(/geminiCostUsd:\s*providerCostUsd/g) || []).length >= 3,
    'all ledger writes must keep the legacy geminiCostUsd alias'
  );
  assert.match(
    server,
    /billingRatesFromPacks\(await getBillingPacks\(\), callData\?\.translationProvider \|\| 'gemini'\)/
  );

  const metricsStart = server.indexOf("app.get('/api/admin/metrics'");
  const metricsBlock = server.slice(
    metricsStart,
    server.indexOf("app.get('/api/admin/wallets'", metricsStart)
  );
  assert.ok(metricsStart > 0 && metricsBlock.length > 0);
  assert.match(metricsBlock, /data\.providerCostUsd \?\? data\.geminiCostUsd/);
  assert.match(metricsBlock, /totalProviderCostUsd/);
  assert.match(metricsBlock, /totalGeminiCostUsd/);
  assert.match(metricsBlock, /costByProvider/);
  assert.doesNotMatch(metricsBlock, /geminiCostPerMinuteUsd:\s*0\.035/);
});

test('admin UI and CSV export use provider cost fields', () => {
  const adminJs = fs.readFileSync(
    new URL('../public/admin/admin.js', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(adminJs, /0\.035/, 'admin.js must not hardcode Gemini cost');
  assert.match(adminJs, /gemini:\s*'Gemini'[^}]*soniox:\s*'Soniox'/);
  assert.match(
    adminJs,
    /Number\(r\.providerCostUsd\s*\?\?\s*r\.geminiCostUsd\)\s*\|\|\s*0/
  );
  assert.match(adminJs, /provider cost/i);

  const adminHtml = fs.readFileSync(
    new URL('../public/admin/index.html', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(
    adminHtml,
    /0\.035/,
    'admin KPI placeholder must not hardcode the Gemini per-minute cost'
  );

  const exportSource = fs.readFileSync(
    new URL('../services/admin/export.js', import.meta.url),
    'utf8'
  );
  assert.match(exportSource, /'translationProvider'/);
  assert.match(exportSource, /'providerCostUsd'/);
});

const ledgerRows = [
  {
    id: 'r1',
    callId: 'c1',
    timestamp: '2026-12-21T10:00:00.000Z',
    callerId: 'u1',
    calleeId: 'u2',
    minuteIndex: 1,
    durationSeconds: 60,
    translationProvider: 'soniox',
    providerCostUsd: 0.03,
    geminiCostUsd: 0.03,
    retailBdt: 20,
    costBdt: 3.6,
    netProfitBdt: 16.4,
  },
  {
    id: 'r2',
    callId: 'c2',
    timestamp: '2026-12-20T10:00:00.000Z',
    callerId: 'u1',
    calleeId: 'u2',
    minuteIndex: 1,
    durationSeconds: 60,
    geminiCostUsd: 0.035,
    retailBdt: 20,
    costBdt: 4.2,
    netProfitBdt: 15.8,
  },
];
const fakeFirestore = {
  collection() {
    const query = {
      orderBy() {
        return query;
      },
      limit() {
        return query;
      },
      async get() {
        return {
          docs: ledgerRows.map((row) => ({
            id: row.id,
            data: () => ({ ...row }),
          })),
        };
      },
    };
    return query;
  },
};
const exported = await buildExport({
  firestore: fakeFirestore,
  auth: null,
  type: 'ledger',
  days: 0,
});
assert.ok(exported, 'ledger export must build');
const lines = exported.csv.replace(/^\uFEFF/, '').trim().split('\r\n');
assert.ok(lines[0].includes('"translationProvider"'));
assert.ok(lines[0].includes('"providerCostUsd"'));
assert.ok(lines[0].includes('"geminiCostUsd"'));
const row1 = lines.find((line) => line.includes('"r1"'));
const row2 = lines.find((line) => line.includes('"r2"'));
assert.ok(row1.includes('"soniox"'), 'export must include translation provider');
assert.ok(row1.includes('"0.03"'), 'export must include providerCostUsd');
assert.ok(row2.includes('"gemini"'), 'legacy rows default to Gemini provider');
assert.ok(row2.includes('"0.035"'), 'legacy geminiCostUsd stays populated');
passed += 1;
console.log(`ok ${passed} - ledger CSV export includes provider columns`);

console.log(`\n${passed} provider cost checks passed`);
