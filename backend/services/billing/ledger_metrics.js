/**
 * Pure aggregation for call_billing_records rows used by admin metrics.
 *
 * Each ledger row stores its retail amount and provider cost as totals (the
 * call-end reconciliation row can cover multiple deducted minutes). Legacy
 * per-minute rows omit those fields, so they fall back to the active rates.
 */
import {
  normalizeProviderId,
  parseProviderCostUsd,
  providerMinuteCostUsd,
} from './provider_costs.js';
import { billingRatesFromPacks } from './rates.js';

function defaultToMillis(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function summarizeLedgerRows(
  rows,
  { rates, cutoffMs = 0, toMillis, env = process.env } = {}
) {
  const list = Array.isArray(rows) ? rows : [];
  const tsToMillis = typeof toMillis === 'function' ? toMillis : defaultToMillis;
  const effectiveRates =
    parseProviderCostUsd(rates?.bdtPerMinute) !== null
      ? rates
      : billingRatesFromPacks(null, 'gemini', env);
  const bdtPerMinute = parseProviderCostUsd(effectiveRates.bdtPerMinute);

  let totalBilledMinutes = 0;
  let totalRetailBdt = 0;
  let totalProviderCostUsd = 0;
  const costByProvider = { gemini: 0, palabra: 0, soniox: 0 };

  for (const row of list) {
    const data = row || {};
    const ts = tsToMillis(
      data.timestamp || data.createdAt || data.completedAt
    );
    if (cutoffMs && ts && ts < cutoffMs) continue;

    const deducted = data.deductedAtEnd;
    const minutes =
      typeof deducted === 'number' &&
      Number.isInteger(deducted) &&
      deducted > 0
        ? deducted
        : 1;
    totalBilledMinutes += minutes;

    const rawRetail = data.retailBdt ?? data.retailRateBdt;
    const parsedRetail = parseProviderCostUsd(rawRetail);
    totalRetailBdt +=
      parsedRetail !== null ? parsedRetail : bdtPerMinute * minutes;

    const providerId = normalizeProviderId(
      data.translationProvider || 'gemini'
    );
    const rawCost = data.providerCostUsd ?? data.geminiCostUsd;
    const parsedCost = parseProviderCostUsd(rawCost);
    const rowCost =
      parsedCost !== null
        ? parsedCost
        : providerMinuteCostUsd(providerId, env) * minutes;
    totalProviderCostUsd += rowCost;
    costByProvider[providerId] += rowCost;
  }

  return {
    totalBilledMinutes,
    totalRetailBdt,
    totalProviderCostUsd,
    costByProvider,
  };
}
