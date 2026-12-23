/** Language selection for guest room pages. */

export const ROOM_LANGS = new Set(['en', 'bn', 'hi', 'ar', 'es', 'fr', 'de']);

export function roomLang(req) {
  const query = String(req.query.lang || '').toLowerCase();
  if (ROOM_LANGS.has(query)) return query;
  const accept = String(req.headers['accept-language'] || '').toLowerCase();
  for (const part of accept.split(',')) {
    const code = part.split(';')[0].trim().slice(0, 2);
    if (ROOM_LANGS.has(code)) return code;
  }
  return 'en';
}
