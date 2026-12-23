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
  resolveProviderCostUsd,
} from '../services/billing/provider_costs.js';
import {
  billingRatesFromPacks,
  exchangeRateFromEnv,
} from '../services/billing/rates.js';
import { summarizeLedgerRows } from '../services/billing/ledger_metrics.js';
import { buildExport } from '../services/admin/export.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

function assertClose(actual, expected, message) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) < 1e-9,
    `${message || 'value'}: expected ${expected}, got ${actual}`
  );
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

test('resolveProviderCostUsd accepts valid row costs and falls back per provider', () => {
  assert.equal(resolveProviderCostUsd(0, 'soniox', {}), 0);
  assert.equal(resolveProviderCostUsd('0', 'soniox', {}), 0);
  assert.equal(resolveProviderCostUsd(0.05, 'gemini', {}), 0.05);
  assert.equal(resolveProviderCostUsd('0.03', 'palabra', {}), 0.03);
  assert.equal(resolveProviderCostUsd(0, 'gemini', { GEMINI_MINUTE_COST_USD: '0.09' }), 0);
  for (const bad of [
    -0.01,
    -1,
    '',
    '   ',
    null,
    undefined,
    'abc',
    'NaN',
    'Infinity',
    Number.NaN,
    Number.POSITIVE_INFINITY,
    {},
    [],
    true,
  ]) {
    assert.equal(
      resolveProviderCostUsd(bad, 'palabra', {}),
      0.08,
      `invalid raw cost ${String(bad)} must fall back to provider rate`
    );
  }
  assert.equal(
    resolveProviderCostUsd(null, 'soniox', { SONIOX_MINUTE_COST_USD: '0.02' }),
    0.02
  );
  assert.equal(
    resolveProviderCostUsd(-1, 'gemini', { GEMINI_MINUTE_COST_USD: '0' }),
    0
  );
});

test('exchangeRateFromEnv requires a finite positive rate', () => {
  assert.equal(exchangeRateFromEnv({}), 120);
  assert.equal(exchangeRateFromEnv({ USD_BDT_RATE: '125' }), 125);
  assert.equal(exchangeRateFromEnv({ USD_BDT_RATE: 130 }), 130);
  assert.equal(exchangeRateFromEnv({ USD_BDT_RATE: ' 118.5 ' }), 118.5);
  for (const bad of ['', '   ', '0', 0, '-5', 'abc', 'NaN', 'Infinity', null, undefined]) {
    assert.equal(
      exchangeRateFromEnv({ USD_BDT_RATE: bad }),
      120,
      `invalid USD_BDT_RATE ${String(bad)} must fall back to 120`
    );
  }
});

test('billingRatesFromPacks derives rates from starter pack, provider and env', () => {
  const defaults = billingRatesFromPacks(null, 'gemini', {});
  assert.equal(defaults.bdtPerMinute, 20);
  assert.equal(defaults.usdtPerMinute, 1);
  assert.equal(defaults.exchangeRate, 120);
  assert.equal(defaults.translationProvider, 'gemini');
  assert.equal(defaults.providerCostUsd, 0.035);
  assert.equal(defaults.geminiCostUsd, 0.035);
  assert.equal(defaults.costBdt, 4.2);

  const custom = billingRatesFromPacks(
    { starter_60: { baseMinutes: 50, priceBdt: 999, priceUsdt: 9 } },
    ' SONIOX ',
    { USD_BDT_RATE: '110', SONIOX_MINUTE_COST_USD: '0.02' }
  );
  assert.equal(custom.bdtPerMinute, 999 / 50);
  assert.equal(custom.usdtPerMinute, 9 / 50);
  assert.equal(custom.exchangeRate, 110);
  assert.equal(custom.translationProvider, 'soniox');
  assert.equal(custom.providerCostUsd, 0.02);
  assert.equal(custom.geminiCostUsd, 0.02);
  assertClose(custom.costBdt, 2.2, 'custom costBdt');

  const firstPack = billingRatesFromPacks(
    { pro_180: { baseMinutes: 180, priceBdt: 3600, priceUsdt: 18 } },
    'palabra',
    {}
  );
  assert.equal(firstPack.bdtPerMinute, 20);
  assert.equal(firstPack.providerCostUsd, 0.08);

  const missingPrices = billingRatesFromPacks(
    { starter_60: { baseMinutes: 0, priceBdt: 0, priceUsdt: 0 } },
    'gemini',
    {}
  );
  assert.equal(missingPrices.bdtPerMinute, 20);
  assert.equal(missingPrices.usdtPerMinute, 1);
});

test('summarizeLedgerRows handles per-minute rows, end rows and legacy fallbacks', () => {
  const rates = billingRatesFromPacks(null, 'gemini', {});
  const rows = [
    {
      timestamp: '2026-12-21T10:00:00.000Z',
      translationProvider: 'soniox',
      providerCostUsd: 0.03,
      geminiCostUsd: 0.03,
      retailBdt: 20,
    },
    { timestamp: 1000 },
    {
      timestamp: '2026-12-21T11:00:00.000Z',
      translationProvider: 'palabra',
      deductedAtEnd: 3,
      providerCostUsd: 0.2,
      retailBdt: 60,
    },
    {
      timestamp: '2026-12-21T12:00:00.000Z',
      translationProvider: 'soniox',
      deductedAtEnd: 2,
    },
  ];
  const summary = summarizeLedgerRows(rows, { rates });
  assert.equal(summary.totalBilledMinutes, 7);
  assert.equal(summary.totalRetailBdt, 140);
  assertClose(
    summary.totalProviderCostUsd,
    0.03 + 0.035 + 0.2 + 0.06,
    'totalProviderCostUsd'
  );
  assertClose(summary.costByProvider.gemini, 0.035, 'gemini cost');
  assertClose(summary.costByProvider.palabra, 0.2, 'palabra cost');
  assertClose(summary.costByProvider.soniox, 0.09, 'soniox cost');

  // Invalid deductedAtEnd values count as a single minute; legacy retailRateBdt
  // is used as the row total.
  const oddRows = [
    { deductedAtEnd: 0, retailRateBdt: 25, providerCostUsd: 0.01 },
    { deductedAtEnd: -2, translationProvider: 'soniox' },
    { deductedAtEnd: 1.5, translationProvider: 'palabra' },
    { deductedAtEnd: '3' },
  ];
  const odd = summarizeLedgerRows(oddRows, { rates });
  assert.equal(odd.totalBilledMinutes, 4);
  assertClose(odd.totalRetailBdt, 25 + 20 + 20 + 20, 'odd retail');
  assertClose(
    odd.totalProviderCostUsd,
    0.01 + 0.03 + 0.08 + 0.035,
    'odd provider cost'
  );
});

test('summarizeLedgerRows applies custom exchange rate, provider costs and cutoff', () => {
  const key = 'SONIOX_MINUTE_COST_USD';
  const previous = process.env[key];
  process.env[key] = '0.05';
  try {
    const rates = billingRatesFromPacks(
      { starter_60: { baseMinutes: 50, priceBdt: 1500, priceUsdt: 15 } },
      'gemini',
      { USD_BDT_RATE: '100' }
    );
    assert.equal(rates.bdtPerMinute, 30);
    assert.equal(rates.exchangeRate, 100);

    const rows = [
      {
        timestamp: '2026-12-20T10:00:00.000Z',
        translationProvider: 'soniox',
        retailBdt: 30,
        providerCostUsd: 0.05,
      },
      {
        timestamp: '2026-12-21T10:00:00.000Z',
        translationProvider: 'soniox',
        deductedAtEnd: 2,
        providerCostUsd: 0.5,
        retailBdt: 60,
      },
      {
        timestamp: '2026-12-21T11:00:00.000Z',
        translationProvider: 'soniox',
        deductedAtEnd: 2,
      },
    ];
    const cutoff = Date.parse('2026-12-21T00:00:00.000Z');
    const summary = summarizeLedgerRows(rows, { rates, cutoffMs: cutoff });
    assert.equal(summary.totalBilledMinutes, 4);
    assert.equal(summary.totalRetailBdt, 120);
    assertClose(summary.totalProviderCostUsd, 0.6, 'custom provider total');
    assertClose(summary.costByProvider.soniox, 0.6, 'custom soniox cost');
    assertClose(summary.costByProvider.gemini, 0, 'untouched gemini cost');

    const all = summarizeLedgerRows(rows, { rates });
    assert.equal(all.totalBilledMinutes, 5);
    assert.equal(all.totalRetailBdt, 150);
    assertClose(all.totalProviderCostUsd, 0.05 + 0.5 + 0.1, 'all provider cost');

    const customTime = summarizeLedgerRows(
      [{ timestamp: { ms: 100 }, retailBdt: 10, providerCostUsd: 0 }],
      { rates: { ...rates, bdtPerMinute: 20 }, cutoffMs: 200, toMillis: (v) => v?.ms ?? 0 }
    );
    assert.equal(customTime.totalBilledMinutes, 0);
    assert.equal(customTime.totalRetailBdt, 0);
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
});

test('summarizeLedgerRows defaults invalid rates and threads env into fallbacks', () => {
  const env = {
    GEMINI_MINUTE_COST_USD: '0.07',
    SONIOX_MINUTE_COST_USD: '0.02',
  };
  const noRates = summarizeLedgerRows(
    [
      { timestamp: 1, translationProvider: 'gemini' },
      { timestamp: 2, translationProvider: 'soniox', deductedAtEnd: 2 },
    ],
    { env }
  );
  assert.equal(noRates.totalBilledMinutes, 3);
  assert.equal(noRates.totalRetailBdt, 60);
  assertClose(noRates.totalProviderCostUsd, 0.07 + 0.04, 'env fallback costs');
  assertClose(noRates.costByProvider.gemini, 0.07, 'default gemini cost');
  assertClose(noRates.costByProvider.soniox, 0.04, 'default soniox cost');

  const badRates = summarizeLedgerRows(
    [{ translationProvider: 'soniox', deductedAtEnd: 2 }],
    { rates: { bdtPerMinute: 'nope' }, env }
  );
  assert.equal(badRates.totalRetailBdt, 40);
  assertClose(badRates.totalProviderCostUsd, 0.04, 'invalid rates fallback cost');
});

test('server billing rates, WS provider tracking and ledger writes are wired', () => {
  const server = fs.readFileSync(
    new URL('../server.js', import.meta.url),
    'utf8'
  );
  const importsFrom = (source, modulePath) => {
    const escaped = modulePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = [...source.matchAll(
      new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*['"]\\./${escaped}['"]`, 'g')
    )];
    const names = new Set();
    for (const match of matches) {
      for (const part of match[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (name) names.add(name);
      }
    }
    return names;
  };
  assert.ok(
    ['normalizeProviderId', 'providerMinuteCostUsd', 'resolveProviderCostUsd'].every(
      (name) => importsFrom(server, 'services/billing/provider_costs.js').has(name)
    ),
    'server must import the provider cost helpers'
  );
  assert.ok(
    importsFrom(server, 'services/billing/rates.js').has('billingRatesFromPacks'),
    'server must import shared billing rates'
  );
  assert.ok(
    importsFrom(server, 'services/billing/ledger_metrics.js').has('summarizeLedgerRows'),
    'server must import the ledger metrics helper'
  );
  assert.doesNotMatch(
    server,
    /function billingRatesFromPacks\(/,
    'server must not keep a duplicate billingRatesFromPacks implementation'
  );

  const ratesSource = fs.readFileSync(
    new URL('../services/billing/rates.js', import.meta.url),
    'utf8'
  );
  assert.match(ratesSource, /exchangeRateFromEnv/);
  assert.match(ratesSource, /normalizeProviderId\(providerId\)/);
  assert.match(ratesSource, /geminiCostUsd:\s*providerCostUsd/);
  assert.match(ratesSource, /costBdt:\s*providerCostUsd \* exchangeRate/);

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
  assert.match(metricsBlock, /await getBillingPacks\(\)/);
  assert.match(metricsBlock, /billingRatesFromPacks\(billingPacks, 'gemini'\)/);
  assert.match(metricsBlock, /summarizeLedgerRows\(billingRows, \{/);
  assert.match(metricsBlock, /cutoffMs: cutoff/);
  assert.match(metricsBlock, /totalProviderCostUsd \* rates\.exchangeRate/);
  assert.match(metricsBlock, /amount \* rates\.exchangeRate/);
  assert.match(metricsBlock, /totalProviderCostUsd/);
  assert.match(metricsBlock, /totalGeminiCostUsd/);
  assert.match(metricsBlock, /totalGeminiCostBdt/);
  assert.match(metricsBlock, /costByProvider/);
  assert.doesNotMatch(metricsBlock, /\*\s*120(?:\.0)?\b/);
  assert.doesNotMatch(metricsBlock, /activeRatePerMinuteBdt:\s*20/);
  assert.doesNotMatch(metricsBlock, /geminiCostPerMinuteUsd:\s*0\.035/);

  const ledgerMetricsSource = fs.readFileSync(
    new URL('../services/billing/ledger_metrics.js', import.meta.url),
    'utf8'
  );
  assert.match(ledgerMetricsSource, /billingRatesFromPacks/);
  assert.match(ledgerMetricsSource, /parseProviderCostUsd/);
  assert.doesNotMatch(ledgerMetricsSource, /resolveProviderCostUsd/);
  assert.match(ledgerMetricsSource, /providerMinuteCostUsd/);
  assert.match(ledgerMetricsSource, /deductedAtEnd/);

  const providerCostsSource = fs.readFileSync(
    new URL('../services/billing/provider_costs.js', import.meta.url),
    'utf8'
  );
  const resolveLedgerMatch = providerCostsSource.match(
    /export function resolveLedgerProviderCost\([\s\S]*?\n\}/
  );
  assert.ok(resolveLedgerMatch, 'resolveLedgerProviderCost must exist in provider_costs.js');
  assert.match(resolveLedgerMatch[0], /resolveProviderCostUsd/);
  assert.doesNotMatch(resolveLedgerMatch[0], /Number\(raw\)/);
});

test('admin UI and CSV export use provider cost fields', () => {
  const adminJs = fs.readFileSync(
    new URL('../public/admin/admin.js', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(adminJs, /0\.035/, 'admin.js must not hardcode Gemini cost');
  assert.match(adminJs, /gemini:\s*'Gemini'[^}]*soniox:\s*'Soniox'/);
  assert.equal(
    (adminJs.match(/(?:const|let|var)\s+providerNames\s*=/g) || []).length,
    1,
    'providerNames map must be declared once at top scope'
  );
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
