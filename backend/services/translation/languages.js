/**
 * App language code mappings for Gemini 4 Live Translate.
 *
 * `GEMINI_TRANSLATE_LANGUAGES` is the documented set of target BCP-47 codes;
 * `geminiLanguageCode` folds app language codes and regional/script variants
 * onto those documented targets. Any code missing here falls back to direct
 * voice in the app instead of failing a call.
 */

/** Normalises an app code (`bn`, `bn-BD`, `en-GB`) to a two-letter key. */
export function normaliseCode(code) {
  return String(code || '')
    .trim()
    .toLowerCase()
    .split('-')[0];
}

/**
 * Official target languages for Gemini 4 Live Translate: 78 languages, 79
 * BCP-47 codes (`no` and `nb` are both accepted for Norwegian). Source: the
 * Live Translate "Supported languages" table.
 */
export const GEMINI_TRANSLATE_LANGUAGES = new Set([
  'af', 'ak', 'sq', 'am', 'ar', 'hy', 'az', 'eu', 'be', 'bn', 'bg', 'my',
  'ca', 'zh-Hans', 'zh-Hant', 'hr', 'cs', 'da', 'nl', 'en', 'et', 'fil',
  'fi', 'fr', 'gl', 'ka', 'de', 'el', 'gu', 'ha', 'he', 'hi', 'hu', 'is',
  'id', 'it', 'ja', 'jv', 'kn', 'kk', 'km', 'rw', 'ko', 'lo', 'lv', 'lt',
  'mk', 'ms', 'ml', 'mr', 'mn', 'ne', 'no', 'nb', 'fa', 'pl', 'pt-BR',
  'pt-PT', 'pa', 'ro', 'ru', 'sr', 'sd', 'si', 'sk', 'sl', 'es', 'su',
  'sw', 'sv', 'ta', 'te', 'th', 'tr', 'uk', 'ur', 'uz', 'vi', 'zu',
]);

const GEMINI_CANONICAL_BY_LOWER = new Map(
  [...GEMINI_TRANSLATE_LANGUAGES].map((code) => [code.toLowerCase(), code])
);

/**
 * Maps the app's language registry codes to the exact BCP-47 codes Gemini Live
 * expects. Chinese and Portuguese need script/region variants; ISO aliases
 * (`tl`, `no`) and regional variants fold to their canonical target.
 */
const GEMINI_CODE_ALIASES = {
  'bn-in': 'bn',
  'bn-bd': 'bn',
  'en-gb': 'en',
  'en-us': 'en',
  'en-in': 'en',
  'es-mx': 'es',
  zh: 'zh-Hans',
  'zh-cn': 'zh-Hans',
  'zh-sg': 'zh-Hans',
  'zh-hans': 'zh-Hans',
  'zh-tw': 'zh-Hant',
  'zh-hk': 'zh-Hant',
  'zh-hant': 'zh-Hant',
  pt: 'pt-BR',
  'pt-br': 'pt-BR',
  'pt-pt': 'pt-PT',
  tl: 'fil',
  fil: 'fil',
  no: 'no',
  nb: 'nb',
  he: 'he',
  iw: 'he',
};

/** Returns the documented Gemini target code, or '' when unsupported. */
export function geminiLanguageCode(code) {
  const raw = String(code || '').trim().toLowerCase();
  if (!raw) return '';
  const base = raw.split('-')[0];
  const candidate =
    GEMINI_CODE_ALIASES[raw] || GEMINI_CODE_ALIASES[base] || raw;
  return (
    GEMINI_CANONICAL_BY_LOWER.get(candidate.toLowerCase()) ||
    GEMINI_CANONICAL_BY_LOWER.get(base) ||
    ''
  );
}
