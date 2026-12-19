/**
 * Translation provider runtime: ordered provider registry, active-provider
 * resolution, language capabilities, admin validation and per-provider
 * descriptions.
 *
 * Also temporarily re-exports the legacy 2-arg pair selector and Azure
 * helpers used by the not-yet-migrated server.js / test_translation_pairs.js;
 * those are removed in Task 5.
 */
import {
  describeProvider,
  pickActiveProvider,
  providerCapabilities,
  validateProviderSelection as validateSelection,
} from './registry.js';
import { geminiProvider } from './providers/gemini.js';
import { palabraProvider } from './providers/palabra.js';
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

// Temporary legacy imports for the old relay/tests until Task 5 removes Azure.
import {
  azureConfigured,
  AzureTranslationSession,
  azureStatus,
} from './azure.js';
import {
  azureLanguage,
  azurePairSupported,
  geminiLanguageCode,
} from './languages.js';

/** Ordered provider descriptors; order drives admin display and fallback. */
export const PROVIDERS = [geminiProvider, palabraProvider];

/** Returns the registered provider descriptor for an id, or null. */
export function getProvider(id) {
  const normalised = String(id ?? '')
    .trim()
    .toLowerCase();
  if (!normalised) return null;
  return PROVIDERS.find((provider) => provider.id === normalised) || null;
}

/**
 * Resolves the active provider for a new call session.
 *
 * Order: stored admin choice (when configured), env TRANSLATION_PROVIDER
 * (default Gemini), first configured provider, or none. A stored choice that
 * is unknown or no longer configured logs a warning and falls through.
 */
export async function resolveActiveProvider({
  db = null,
  fresh = false,
  env = process.env,
} = {}) {
  const storedProvider = await getStoredProvider(db, { fresh });
  const picked = pickActiveProvider({
    providers: PROVIDERS,
    storedId: storedProvider,
    envValue: env?.TRANSLATION_PROVIDER || '',
    env,
  });

  if (storedProvider && picked.source !== 'admin') {
    console.warn(
      `[translation] stored provider "${storedProvider}" is unavailable; ` +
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
  resetStoredProvider,
  saveStoredProvider,
  sweepCallProviderPins,
};

// --- Temporary legacy exports (delete in Task 5) --------------------------

/** Legacy: Azure is dormant and opt-in only. */
export function azureEnabled() {
  const requested =
    (process.env.TRANSLATION_PROVIDER || '').trim().toLowerCase() === 'azure';
  return (
    requested &&
    process.env.AZURE_TRANSLATION_ENABLED === 'true' &&
    azureConfigured()
  );
}

/** Legacy 2-arg selector used by the old relay until Task 5. */
export function activeProvider() {
  return azureEnabled() ? 'azure' : 'gemini';
}

export function geminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/**
 * Legacy 2-arg pair selector kept until Task 5.
 *
 * Returns 'gemini' | 'azure' | null for the old server/tests. The registry's
 * 3-arg providerForPair(provider, from, to) is deliberately not re-exported
 * here until Task 5 switches those callers.
 */
export function providerForPair(fromCode, toCode) {
  if (azureEnabled() && azurePairSupported(fromCode, toCode)) return 'azure';
  if (!geminiConfigured()) return null;
  if (!geminiLanguageCode(fromCode) || !geminiLanguageCode(toCode)) return null;
  return 'gemini';
}

export function providerStatus() {
  return {
    provider: activeProvider(),
    azure: { ...azureStatus(), enabled: azureEnabled() },
    geminiConfigured: geminiConfigured(),
    fallback: azureEnabled() ? 'gemini' : null,
  };
}

export {
  AzureTranslationSession,
  azureConfigured,
  azureLanguage,
  azurePairSupported,
  geminiLanguageCode,
};
