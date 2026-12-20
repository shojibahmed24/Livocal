/**
 * Canonical app language code -> Soniox ISO language code.
 *
 * Only app languages that Soniox can both transcribe and translate are listed.
 * Deliberately excluded:
 * - `zh-TW`: Soniox TTS supports Simplified Chinese only.
 * - `pa`: Punjabi is listed for TTS but absent from Soniox's translation table.
 * - `ne`, `si`, `as`, `or`, `my`, `km`, `lo`, `mn`, `ps`, `am`, `ha`, `yo`,
 *   `zu`, `jv`, `sd`, `rw`: no Soniox language code.
 */
export const SONIOX_LANGUAGES = {
  bn: 'bn',
  'bn-IN': 'bn',
  en: 'en',
  'en-GB': 'en',
  es: 'es',
  'es-MX': 'es',
  ar: 'ar',
  hi: 'hi',
  ur: 'ur',
  fr: 'fr',
  de: 'de',
  zh: 'zh',
  ja: 'ja',
  ko: 'ko',
  pt: 'pt',
  'pt-PT': 'pt',
  ru: 'ru',
  tr: 'tr',
  it: 'it',
  id: 'id',
  ms: 'ms',
  ta: 'ta',
  te: 'te',
  mr: 'mr',
  gu: 'gu',
  kn: 'kn',
  ml: 'ml',
  th: 'th',
  vi: 'vi',
  tl: 'tl',
  fa: 'fa',
  he: 'he',
  uz: 'uz',
  kk: 'kk',
  az: 'az',
  nl: 'nl',
  pl: 'pl',
  uk: 'uk',
  el: 'el',
  cs: 'cs',
  ro: 'ro',
  hu: 'hu',
  sv: 'sv',
  da: 'da',
  fi: 'fi',
  no: 'no',
  bg: 'bg',
  hr: 'hr',
  sr: 'sr',
  sk: 'sk',
  sl: 'sl',
  lt: 'lt',
  lv: 'lv',
  et: 'et',
  ca: 'ca',
  sw: 'sw',
  af: 'af',
  su: 'su',
};

/** Supported canonical app codes in APP_LANGUAGE_CODES order. */
export const SONIOX_SUPPORTED_CODES = Object.keys(SONIOX_LANGUAGES);

/** Returns the Soniox ISO code for an exact supported app code, or ''. */
export function sonioxLanguage(code) {
  const key = typeof code === 'string' ? code.trim() : '';
  return Object.prototype.hasOwnProperty.call(SONIOX_LANGUAGES, key)
    ? SONIOX_LANGUAGES[key]
    : '';
}
