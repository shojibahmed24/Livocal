export const PROFILE_RESERVED = new Set([
  'admin', 'api', 'app', 'book', 'u', 'p', 'help', 'support', 'login',
  'settings', 'www', 'mail', 'root', 'livocal',
]);

export function normalizeUsername(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,22}[a-z0-9])$/.test(value)) return null;
  if (PROFILE_RESERVED.has(value)) return null;
  return value;
}
