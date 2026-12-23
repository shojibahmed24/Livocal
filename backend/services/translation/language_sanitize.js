/** Language descriptor sanitization for live call sessions. */

export const SAFE_LANG_CODE_REGEX = /^[a-zA-Z]{2,4}(-[a-zA-Z0-9]{2,4})?$/;
export const SAFE_NAME_REGEX = /^[a-zA-Z0-9\s()/\-]{2,40}$/;


export const DEFAULT_LANG_A = { code: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', speechStyleHint: 'spoken conversational Bengali' };
export const DEFAULT_LANG_B = { code: 'en', englishName: 'English', nativeName: 'English', speechStyleHint: 'clear conversational English' };

/**
 * Sanitizes language descriptors to prevent prompt injection and prototype pollution.
 */
export function sanitizeLanguage(lang, fallback) {
  if (!lang) return fallback;
  if (typeof lang === 'string') {
    const code = lang.trim();
    if (SAFE_LANG_CODE_REGEX.test(code)) {
      return { code, englishName: code, nativeName: code, speechStyleHint: '' };
    }
    return fallback;
  }
  if (typeof lang === 'object' && lang !== null) {
    const code = (typeof lang.code === 'string' && SAFE_LANG_CODE_REGEX.test(lang.code.trim()))
      ? lang.code.trim()
      : fallback.code;
    const rawEnglish = (typeof lang.englishName === 'string') ? lang.englishName.trim() : (typeof lang.name === 'string' ? lang.name.trim() : '');
    const englishName = (rawEnglish.length > 0 && SAFE_NAME_REGEX.test(rawEnglish))
      ? rawEnglish
      : fallback.englishName;
    const rawNative = typeof lang.nativeName === 'string' ? lang.nativeName.replace(/[\r\n\t]/g, ' ').trim() : '';
    const nativeName = (rawNative.length > 0 && rawNative.length <= 40 && !/[{}[\]<>]/.test(rawNative))
      ? rawNative
      : fallback.nativeName;
    const rawHint = typeof lang.speechStyleHint === 'string' ? lang.speechStyleHint.replace(/[\r\n\t]/g, ' ').trim() : '';
    const speechStyleHint = (rawHint.length > 0 && rawHint.length <= 80 && /^[a-zA-Z0-9\s()/\-]+$/.test(rawHint))
      ? rawHint
      : (fallback.speechStyleHint || '');

    return { code, englishName, nativeName, speechStyleHint };
  }
  return fallback;
}
