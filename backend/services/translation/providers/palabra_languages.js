/**
 * App language code -> Palabra.ai source/target language codes.
 *
 * Only app languages that Palabra can both transcribe and translate are listed.
 * Bangla (`bn`, `bn-IN`) is intentionally absent: Palabra has no Bangla
 * target/TTS support, so those languages stay on direct voice.
 */
export const PALABRA_LANGUAGES = {
  en: { source: 'en', target: 'en' },
  'en-GB': { source: 'en', target: 'en-gb' },
  es: { source: 'es', target: 'es' },
  'es-MX': { source: 'es', target: 'es-mx' },
  ar: { source: 'ar', target: 'ar' },
  hi: { source: 'hi', target: 'hi' },
  ur: { source: 'ur', target: 'ur' },
  fr: { source: 'fr', target: 'fr' },
  de: { source: 'de', target: 'de' },
  zh: { source: 'zh', target: 'zh-hans' },
  'zh-TW': { source: 'zh', target: 'zh-hant' },
  ja: { source: 'ja', target: 'ja' },
  ko: { source: 'ko', target: 'ko' },
  pt: { source: 'pt', target: 'pt-br' },
  'pt-PT': { source: 'pt', target: 'pt-eu' },
  ru: { source: 'ru', target: 'ru' },
  tr: { source: 'tr', target: 'tr' },
  it: { source: 'it', target: 'it' },
  id: { source: 'id', target: 'id' },
  ms: { source: 'ms', target: 'ms' },
  ta: { source: 'ta', target: 'ta' },
  th: { source: 'th', target: 'th' },
  vi: { source: 'vi', target: 'vi' },
  tl: { source: 'fil', target: 'fil' },
  he: { source: 'he', target: 'he' },
  kk: { source: 'kk', target: 'kk' },
  nl: { source: 'nl', target: 'nl' },
  pl: { source: 'pl', target: 'pl' },
  uk: { source: 'uk', target: 'uk' },
  el: { source: 'el', target: 'el' },
  cs: { source: 'cs', target: 'cs' },
  ro: { source: 'ro', target: 'ro' },
  hu: { source: 'hu', target: 'hu' },
  sv: { source: 'sv', target: 'sv' },
  da: { source: 'da', target: 'da' },
  fi: { source: 'fi', target: 'fi' },
  no: { source: 'no', target: 'no' },
  bg: { source: 'bg', target: 'bg' },
  hr: { source: 'hr', target: 'hr' },
  sr: { source: 'sr', target: 'sr' },
  sk: { source: 'sk', target: 'sk' },
  sl: { source: 'sl', target: 'sl' },
  lt: { source: 'lt', target: 'lt' },
  lv: { source: 'lv', target: 'lv' },
  et: { source: 'et', target: 'et' },
  ca: { source: 'ca', target: 'ca' },
  sw: { source: 'sw', target: 'sw' },
};

/** Returns Palabra source/target codes for a canonical app code, or null. */
export function palabraLanguage(code) {
  const key = typeof code === 'string' ? code.trim() : '';
  return Object.prototype.hasOwnProperty.call(PALABRA_LANGUAGES, key)
    ? { ...PALABRA_LANGUAGES[key] }
    : null;
}
