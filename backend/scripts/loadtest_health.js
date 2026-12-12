/**
 * Light public-endpoint load check for the Render relay.
 * It does NOT consume translation/AI credits and does not create accounts.
 *
 * Usage (from backend/):
 *   node scripts/loadtest_health.js
 *   LOADTEST_BASE=https://livocal.app LOADTEST_P95_MS=1500 node scripts/loadtest_health.js
 */
const BASE = process.env.LOADTEST_BASE || 'https://livocal.app';
const CONCURRENCY = Number(process.env.LOADTEST_CONCURRENCY || 30);
const ROUNDS = Number(process.env.LOADTEST_ROUNDS || 10);
const TIMEOUT_MS = Number(process.env.LOADTEST_TIMEOUT_MS || 15000);
const P95_LIMIT_MS = Number(process.env.LOADTEST_P95_MS || 1500);
const MAX_FAILURES = Number(process.env.LOADTEST_MAX_FAILURES || 0);

const paths = ['/health', '/api', '/privacy-policy', '/.well-known/assetlinks.json'];

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function one(url) {
  const start = performance.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  await res.arrayBuffer();
  return { ms: performance.now() - start, status: res.status };
}

(async () => {
  const latencies = [];
  const statuses = new Map();
  let failures = 0;
  const started = performance.now();

  for (let round = 0; round < ROUNDS; round += 1) {
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async (_, i) => {
        const path = paths[(round + i) % paths.length];
        try {
          const result = await one(BASE + path);
          latencies.push(result.ms);
          statuses.set(result.status, (statuses.get(result.status) || 0) + 1);
          if (result.status < 200 || result.status >= 400) failures += 1;
        } catch (err) {
          failures += 1;
          statuses.set('network', (statuses.get('network') || 0) + 1);
        }
      })
    );
  }

  const total = latencies.length + failures;
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const p99 = percentile(latencies, 99);
  const summary = {
    target: BASE,
    concurrency: CONCURRENCY,
    rounds: ROUNDS,
    requests: total,
    statuses: Object.fromEntries(statuses),
    latencyMs: {
      p50: Math.round(p50),
      p95: Math.round(p95),
      p99: Math.round(p99),
    },
    wallSeconds: Number(((performance.now() - started) / 1000).toFixed(1)),
    failures,
    thresholds: { p95: P95_LIMIT_MS, maxFailures: MAX_FAILURES },
  };
  console.log(JSON.stringify(summary, null, 2));

  if (failures > MAX_FAILURES) {
    console.error(`FAIL: ${failures} failure(s) > ${MAX_FAILURES}`);
    process.exitCode = 1;
  } else if (p95 > P95_LIMIT_MS) {
    console.error(`FAIL: p95 ${Math.round(p95)}ms > ${P95_LIMIT_MS}ms`);
    process.exitCode = 1;
  } else {
    console.log('PASS: load thresholds met');
  }
})();
