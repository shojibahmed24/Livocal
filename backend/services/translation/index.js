/**
 * Translation provider runtime: ordered provider registry, active-provider
 * resolution, language capabilities, admin validation and per-provider
 * descriptions.
 */
import { sanitizeLogText } from './log_safety.js';
import {
  describeProvider,
  pickActiveProvider,
  providerCapabilities,
  providerForPair,
  validateProviderSelection as validateSelection,
} from './registry.js';
import { geminiProvider } from './providers/gemini.js';
import { palabraProvider } from './providers/palabra.js';
import { sonioxProvider } from './providers/soniox.js';
import {
  PROVIDER_SETTING_DOC,
  getStoredProvider,
  invalidateStoredProviderCache,
  resetStoredProvider,
  saveStoredProvider,
} from './provider_setting.js';
import {
  MAX_CALL_PINS,
  PIN_TTL_MS,
  _resetCallPinsForTests,
  clearCallProviderPin,
  getCallProviderPin,
  pinCallProvider,
  sweepCallProviderPins,
} from './pinning.js';

/** Ordered provider descriptors; order drives admin display and fallback. */
export const PROVIDERS = [geminiProvider, palabraProvider, sonioxProvider];

/** Returns the registered provider descriptor for an id, or null. */
export function getProvider(id) {
  const normalised = String(id ?? '')
    .trim()
    .toLowerCase();
  if (!normalised) return null;
  return (
    PROVIDERS.find(
      (provider) =>
        String(provider.id).trim().toLowerCase() === normalised
    ) || null
  );
}

/**
 * Resolves the active provider for a new call session.
 *
 * Order: stored admin choice (when configured), env TRANSLATION_PROVIDER
 * (default Gemini), first configured provider, or none. The stored setting is
 * read fresh from Firestore on every resolution so an admin switch on one
 * relay instance governs new calls on every instance immediately; other
 * callers of getStoredProvider keep the short cache. A stored choice that is
 * unknown or no longer configured logs a warning and falls through.
 */
export async function resolveActiveProvider({
  db = null,
  fresh = false,
  env = process.env,
} = {}) {
  // `fresh` is accepted for backwards compatibility; resolution always reads
  // the stored setting fresh so call-time switches apply across instances.
  void fresh;
  const storedProvider = await getStoredProvider(db, { fresh: true });
  const picked = pickActiveProvider({
    providers: PROVIDERS,
    storedId: storedProvider,
    envValue: env?.TRANSLATION_PROVIDER || '',
    env,
  });

  if (storedProvider && picked.source !== 'admin') {
    console.warn(
      `[translation] stored provider "${sanitizeLogText(
        storedProvider
      )}" is unavailable; ` +
        `using ${picked.provider?.id || 'none'} (${picked.source})`
    );
  }

  return {
    provider: picked.provider,
    source: picked.source,
    storedProvider,
  };
}

/** Clears cached provider resolution state so admin changes apply now. */
export function invalidateProviderCache() {
  invalidateStoredProviderCache();
}

/** App capability snapshot for the currently active provider. */
export async function getActiveCapabilities({
  db = null,
  fresh = false,
  env = process.env,
} = {}) {
  const { provider } = await resolveActiveProvider({ db, fresh, env });
  const { provider: providerId, languages } = providerCapabilities(provider);
  return {
    provider: providerId,
    languages,
    updatedAt: new Date().toISOString(),
  };
}

/** Validates an admin provider selection against registered descriptors. */
export function validateProviderSelection(id, env = process.env) {
  return validateSelection(id, PROVIDERS, env);
}

/** Serialises every registered provider for status/admin endpoints. */
export function describeProviders({ env = process.env } = {}) {
  return PROVIDERS.map((provider) => describeProvider(provider, env));
}

export {
  MAX_CALL_PINS,
  PIN_TTL_MS,
  PROVIDER_SETTING_DOC,
  _resetCallPinsForTests,
  clearCallProviderPin,
  getCallProviderPin,
  getStoredProvider,
  invalidateStoredProviderCache,
  pinCallProvider,
  providerCapabilities,
  providerForPair,
  resetStoredProvider,
  saveStoredProvider,
  sweepCallProviderPins,
};
