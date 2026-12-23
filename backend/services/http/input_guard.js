/** Rejects prototype-pollution style keys before routes inspect request data. */

export const FORBIDDEN_INPUT_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export function hasForbiddenInputKey(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenInputKey(item, depth + 1));
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_INPUT_KEYS.has(key)) return true;
    if (hasForbiddenInputKey(value[key], depth + 1)) return true;
  }
  return false;
}
