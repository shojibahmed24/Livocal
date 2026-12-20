/**
 * Provider error-code allow-list mapping for app-facing translation errors.
 *
 * Provider adapters may emit provider-specific codes for diagnostics, but the
 * app only understands generic translation error codes. Anything unrecognised
 * falls back to a generic provider error.
 */
export function normalizeProviderErrorCode(
  code,
  fallback = 'TRANSLATION_PROVIDER_ERROR'
) {
  const value = typeof code === 'string' ? code.trim() : '';
  if (value === 'TRANSLATION_CAPACITY') return 'TRANSLATION_CAPACITY';
  if (
    value === 'LANG_UNSUPPORTED' ||
    value.endsWith('_LANG_UNSUPPORTED') ||
    value.endsWith('_SAME_LANGUAGE_DIRECT')
  ) {
    return 'LANG_UNSUPPORTED';
  }
  if (
    value === 'TRANSLATION_UNAVAILABLE' ||
    value.endsWith('_NOT_CONFIGURED') ||
    value.includes('MISSING_API_KEY')
  ) {
    return 'TRANSLATION_UNAVAILABLE';
  }
  return fallback;
}
