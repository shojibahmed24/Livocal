/**
 * Strips CR/LF and truncates untrusted text before writing single-line logs.
 */
export function sanitizeLogText(value, max = 120) {
  const limit =
    typeof max === 'number' && Number.isFinite(max) && max > 0
      ? Math.floor(max)
      : 120;
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, limit);
}
