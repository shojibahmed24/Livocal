/**
 * Pure provider registry helpers shared by the translation runtime and admin UI.
 *
 * Provider descriptors own language normalisation: `supportsCode(code)` is
 * called with canonical app language codes and must return a boolean.
 */
import { APP_LANGUAGE_CODES, isSameLanguageFamily } from './app_languages.js';

function normaliseId(value) {
  return value == null ? '' : String(value).trim().toLowerCase();
}

function providerMatchesId(provider, normalisedId) {
  return normaliseId(provider?.id) === normalisedId;
}

function supportedCodesFor(provider) {
  if (typeof provider?.supportedCodes !== 'function') return [];
  try {
    const codes = provider.supportedCodes();
    return Array.isArray(codes) ? [...codes] : [];
  } catch (_) {
    return [];
  }
}

/**
 * Selects the active provider descriptor.
 *
 * Order:
 * 1. stored admin selection when it exists and is configured (`admin`)
 * 2. TRANSLATION_PROVIDER env value, defaulting to `gemini` (`env`, or
 *    `env_fallback` when a stored selection was present but unusable)
 * 3. first configured provider in registry order (`fallback`)
 * 4. none configured (`{ provider: null, source: 'none' }`)
 */
export function pickActiveProvider({
  providers = [],
  storedId = null,
  envValue = '',
  env = process.env,
} = {}) {
  const list = Array.isArray(providers) ? providers : [];
  const stored = normaliseId(storedId);

  if (stored) {
    const adminChoice = list.find((provider) =>
      providerMatchesId(provider, stored)
    );
    if (adminChoice && adminChoice.isConfigured(env)) {
      return { provider: adminChoice, source: 'admin' };
    }
  }

  const requested = normaliseId(envValue) || 'gemini';
  const envChoice = list.find((provider) =>
    providerMatchesId(provider, requested)
  );
  if (envChoice && envChoice.isConfigured(env)) {
    return { provider: envChoice, source: stored ? 'env_fallback' : 'env' };
  }

  const fallback = list.find((provider) => provider.isConfigured(env));
  if (fallback) {
    return { provider: fallback, source: 'fallback' };
  }

  return { provider: null, source: 'none' };
}

/**
 * Returns the provider only when it supports both sides of the pair and the
 * pair is not same-language family (dialect/script variants of one language).
 */
export function providerForPair(provider, fromCode, toCode) {
  if (!provider) return null;
  if (isSameLanguageFamily(fromCode, toCode)) return null;
  if (!provider.supportsCode(fromCode) || !provider.supportsCode(toCode)) {
    return null;
  }
  return provider;
}

/** Summarises the provider's translatable languages for capability APIs. */
export function providerCapabilities(provider) {
  if (!provider) return { provider: null, languages: [] };
  return {
    provider: provider.id,
    languages: supportedCodesFor(provider),
  };
}

/** Validates an admin provider selection against the configured descriptors. */
export function validateProviderSelection(providerId, providers, env = process.env) {
  const list = Array.isArray(providers) ? providers : [];
  const id = normaliseId(providerId);
  const provider = list.find((candidate) => providerMatchesId(candidate, id));
  if (!provider) {
    return { ok: false, error: 'invalid_provider' };
  }
  if (!provider.isConfigured(env)) {
    return { ok: false, error: 'not_configured' };
  }
  return { ok: true, provider };
}

/** Serialises a provider descriptor for status and admin endpoints. */
export function describeProvider(provider, env = process.env) {
  if (!provider) return null;
  const supported = supportedCodesFor(provider);
  const notes =
    typeof provider.notes === 'function' ? provider.notes() : provider.notes;
  const limits =
    typeof provider.limits === 'function' ? provider.limits() : provider.limits;
  return {
    id: provider.id,
    displayName: provider.displayName,
    configured: Boolean(provider.isConfigured(env)),
    requiredEnv: Array.isArray(provider.requiredEnv)
      ? [...provider.requiredEnv]
      : [],
    supportedCount: supported.length,
    totalCount: APP_LANGUAGE_CODES.length,
    notes: notes || '',
    limits: limits ? { ...limits } : {},
  };
}
