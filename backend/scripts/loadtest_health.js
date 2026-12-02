/**
 * Light public-endpoint load check for the Render relay.
 * It does NOT consume translation/AI credits and does not create accounts.
 *
 * Usage (from backend/):
 *   node scripts/loadtest_health.js
 */
const BASE = process.env.LOADTEST_BASE || 'https://livocal.app';
const CONCURRENCY = Number(process.env.LOADTEST_CONCURRENCY || 30);
const ROUNDS = Number(process.env.LOADTEST_ROUNDS || 10);

const paths = ['/health', '/api', '/privacy-policy', '/.well-known/assetlinks.json'];

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function one(url) {
  const start = performance.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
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
  console.log(`target=${BASE} concurrency=${CONCURRENCY} rounds=${ROUNDS} requests=${total}`);
  console.log(`statuses=${JSON.stringify(Object.fromEntries(statuses))}`);
  console.log(
    `latency ms: p50=${percentile(latencies, 50).toFixed(0)} ` +
      `p95=${percentile(latencies, 95).toFixed(0)} ` +
      `p99=${percentile(latencies, 99).toFixed(0)}`
  );
  console.log(`wall=${((performance.now() - started) / 1000).toFixed(1)}s failures=${failures}`);
  if (failures > 0) process.exitCode = 1;
})();
