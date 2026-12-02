import { azureConfigured, AzureTranslationSession, azureStatus } from './azure.js';
import {
  azureLanguage,
  azurePairSupported,
  geminiLanguageCode,
} from './languages.js';

export const PROVIDERS = ['azure', 'gemini'];

/** Which translation engine the relay should use for new calls. */
export function activeProvider() {
  const raw = (process.env.TRANSLATION_PROVIDER || 'azure').trim().toLowerCase();
  return PROVIDERS.includes(raw) ? raw : 'azure';
}

export function geminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/**
 * Picks the engine for one language pair.
 *
 * Azure is preferred where it has both a recogniser and a neural voice. When
 * it does not (many of the 70+ app languages), Gemini Live is used instead so
 * a call is not silently downgraded to direct voice. Returns null when no
 * engine can translate the pair.
 */
export function providerForPair(fromCode, toCode) {
  const preferred = activeProvider();
  if (preferred === 'gemini') {
    return geminiConfigured() ? 'gemini' : null;
  }
  if (azurePairSupported(fromCode, toCode)) return 'azure';
  return geminiConfigured() ? 'gemini' : null;
}

export function providerStatus() {
  return {
    provider: activeProvider(),
    azure: azureStatus(),
    geminiConfigured: geminiConfigured(),
    fallback: 'gemini',
  };
}

export {
  AzureTranslationSession,
  azureConfigured,
  azureLanguage,
  azurePairSupported,
  geminiLanguageCode,
};
