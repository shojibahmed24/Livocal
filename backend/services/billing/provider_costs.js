/**
 * Per-provider realtime translation cost accounting.
 *
 * Rates are USD per billed call minute. Environment overrides let operators
 * tune vendor pricing without code changes; invalid values fall back to the
 * per-provider defaults.
 */
export const PROVIDER_COST_DEFAULTS = Object.freeze({
  gemini: 0.035,
  palabra: 0.08,
  soniox: 0.03,
});

export const PROVIDER_COST_ENV = Object.freeze({
  gemini: 'GEMINI_MINUTE_COST_USD',
  palabra: 'PALABRA_MINUTE_COST_USD',
  soniox: 'SONIOX_MINUTE_COST_USD',
});

const PROVIDER_IDS = new Set(Object.keys(PROVIDER_COST_DEFAULTS));

export function normalizeProviderId(id) {
  if (typeof id !== 'string') return 'gemini';
  const normalized = id.trim().toLowerCase();
  return PROVIDER_IDS.has(normalized) ? normalized : 'gemini';
}

export function providerMinuteCostUsd(providerId, env = process.env) {
  const provider = normalizeProviderId(providerId);
  const raw = env?.[PROVIDER_COST_ENV[provider]];
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const cost = Number(raw);
    if (Number.isFinite(cost) && cost >= 0) return cost;
  }
  return PROVIDER_COST_DEFAULTS[provider];
}

/**
 * Parses a stored per-row USD cost. Returns null when the raw value is not a
 * finite non-negative number so callers can apply their own fallback.
 */
export function parseProviderCostUsd(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

/**
 * Resolves a stored USD cost override, falling back to the per-provider
 * minute rate when the raw value is missing or invalid.
 */
export function resolveProviderCostUsd(
  raw,
  providerId = 'gemini',
  env = process.env
) {
  const parsed = parseProviderCostUsd(raw);
  return parsed !== null ? parsed : providerMinuteCostUsd(providerId, env);
}

export function resolveLedgerProviderCost(
  record,
  providerId = normalizeProviderId(record?.translationProvider || 'gemini')
) {
  return resolveProviderCostUsd(
    record?.providerCostUsd ?? record?.geminiCostUsd,
    providerId
  );
}
