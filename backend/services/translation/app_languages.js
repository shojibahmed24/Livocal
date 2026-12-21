/**
 * Canonical app language codes in registry order.
 *
 * Mirrors `CallLanguageRegistry.allLanguages` in
 * `lib/features/calls/models/call_language.dart`. Keep both lists in sync;
 * `scripts/test_translation_registry.js` checks parity.
 */
export const APP_LANGUAGE_CODES = [
  'bn', 'bn-IN', 'en', 'en-GB', 'es', 'es-MX', 'ar', 'hi', 'ur', 'fr', 'de',
  'zh', 'zh-TW', 'ja', 'ko', 'pt', 'pt-PT', 'ru', 'tr', 'it', 'id', 'ms',
  'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'pa', 'ne', 'si', 'as', 'or', 'th',
  'vi', 'tl', 'my', 'km', 'lo', 'mn', 'fa', 'he', 'ps', 'uz', 'kk', 'az',
  'nl', 'pl', 'uk', 'el', 'cs', 'ro', 'hu', 'sv', 'da', 'fi', 'no', 'bg',
  'hr', 'sr', 'sk', 'sl', 'lt', 'lv', 'et', 'ca', 'sw', 'am', 'ha', 'yo',
  'zu', 'af', 'jv', 'su', 'sd', 'rw',
];

/** Shared app-facing error message for same-language calls on direct voice. */
export const SAME_LANGUAGE_DIRECT_MESSAGE =
  'Same-language calls use direct voice.';

const LANGUAGE_FAMILY_ALIASES = {
  fil: 'tl',
  nb: 'no',
  iw: 'he',
  in: 'id',
  jw: 'jv',
  mo: 'ro',
};

export function normaliseLanguageFamilyBase(code) {
  if (typeof code !== 'string') return '';
  const base = code.trim().toLowerCase().replace(/_/g, '-').split('-')[0];
  if (!base) return '';
  return Object.prototype.hasOwnProperty.call(LANGUAGE_FAMILY_ALIASES, base)
    ? LANGUAGE_FAMILY_ALIASES[base]
    : base;
}

/**
 * Returns true when two language codes resolve to the same base language
 * family (e.g. `bn`/`bn-IN`, `tl`/`fil`, `he`/`iw`).
 */
export function isSameLanguageFamily(codeA, codeB) {
  const baseA = normaliseLanguageFamilyBase(codeA);
  const baseB = normaliseLanguageFamilyBase(codeB);
  if (!baseA || !baseB) return false;
  return baseA === baseB;
}
