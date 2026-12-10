import { azureConfigured, AzureTranslationSession, azureStatus } from './azure.js';
import {
  azureLanguage,
  azurePairSupported,
  geminiLanguageCode,
} from './languages.js';

export const PROVIDERS = ['gemini', 'azure'];

/**
 * Azure is dormant and opt-in only.
 *
 * It is selected only when the deployment explicitly asks for it AND turns on
 * AZURE_TRANSLATION_ENABLED. A stale TRANSLATION_PROVIDER=azure left on an old
 * deployment must never switch live calls back to Microsoft.
 */
export function azureEnabled() {
  const requested =
    (process.env.TRANSLATION_PROVIDER || '').trim().toLowerCase() === 'azure';
  return (
    requested &&
    process.env.AZURE_TRANSLATION_ENABLED === 'true' &&
    azureConfigured()
  );
}

/** Which translation engine the relay should use for new calls. */
export function activeProvider() {
  return azureEnabled() ? 'azure' : 'gemini';
}

export function geminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/**
 * Picks the engine for one language pair.
 *
 * Gemini 4 Live Translate is the product default for every app language.
 * Azure is only used when it is explicitly enabled and supports both sides of
 * the pair. Returns null when no engine can translate the pair.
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
