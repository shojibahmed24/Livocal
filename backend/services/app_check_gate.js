/**
 * App Check path gate helpers. Express treats routes case-insensitively and
 * ignores trailing slashes by default, so the enforcement list must normalize
 * paths exactly the same way (and fail closed on undecodable paths).
 */
export function normalizeAppCheckPath(rawPath) {
  let value = String(rawPath || '').split(/[?#]/)[0].trim();
  if (!value) return '';
  for (let i = 0; i < 2; i += 1) {
    try {
      const decoded = decodeURIComponent(value);
      if (decoded === value) break;
      value = decoded;
    } catch (_) {
      return '';
    }
  }
  value = value.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  if (!value.startsWith('/')) value = `/${value}`;
  value = value.replace(/\/+$/, '') || '/';
  return value.toLowerCase();
}

export function isAppCheckProtectedPath(rawPath, protectedPaths) {
  const normalized = normalizeAppCheckPath(rawPath);
  if (!normalized) return true;
  for (const entry of protectedPaths || []) {
    if (normalizeAppCheckPath(entry) === normalized) return true;
  }
  return false;
}
