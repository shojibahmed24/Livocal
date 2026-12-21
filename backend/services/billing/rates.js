/**
 * Shared billing rates derived from the admin-editable minute packs.
 *
 * Every billing path (per-minute relay metering, call-end reconciliation and
 * admin metrics) reads its retail and provider-cost rates from here so the
 * numbers cannot drift between surfaces.
 */
import { normalizeProviderId, providerMinuteCostUsd } from './provider_costs.js';

export const DEFAULT_USD_BDT_RATE = 120;

export function exchangeRateFromEnv(env = process.env) {
  const raw = env?.USD_BDT_RATE;
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const rate = Number(raw);
    if (Number.isFinite(rate) && rate > 0) return rate;
  }
  return DEFAULT_USD_BDT_RATE;
}

export function billingRatesFromPacks(
  packs,
  providerId = 'gemini',
  env = process.env
) {
  const pack =
    packs?.starter_60 ||
    (packs && typeof packs === 'object' ? Object.values(packs)[0] : null);
  const minutes = Math.max(1, Number(pack?.baseMinutes) || 1);
  const priceBdt = Number(pack?.priceBdt) || 20;
  const priceUsdt = Number(pack?.priceUsdt) || 1;
  const exchangeRate = exchangeRateFromEnv(env);
  const translationProvider = normalizeProviderId(providerId);
  const providerCostUsd = providerMinuteCostUsd(translationProvider, env);
  return {
    bdtPerMinute: priceBdt / minutes,
    usdtPerMinute: priceUsdt / minutes,
    exchangeRate,
    translationProvider,
    providerCostUsd,
    geminiCostUsd: providerCostUsd,
    costBdt: providerCostUsd * exchangeRate,
  };
}
