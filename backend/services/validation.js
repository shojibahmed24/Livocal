/** Small input-sanitization helpers shared by API routes. */

export function sanitizeBoundedNote(val, maxLen = 500) {
  if (val === undefined || val === null) return '';
  return String(val).trim().slice(0, maxLen);
}
