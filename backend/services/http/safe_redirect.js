'use strict';

/**
 * Only allow same-origin, relative buyer paths as post-login redirect targets.
 * Rejects protocol-relative, backslash-normalized, and control-character tricks.
 */
export function safeBuyerNext(value) {
  const raw = String(value || '');
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/buyer';
  if (/[\\\u0000-\u001f\u007f]/.test(raw) || /%5c/i.test(raw)) return '/buyer';
  let parsed;
  try {
    parsed = new URL(raw, 'https://livocal.invalid');
  } catch (_) {
    return '/buyer';
  }
  if (parsed.origin !== 'https://livocal.invalid') return '/buyer';
  const next = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (!next.startsWith('/') || next.startsWith('//')) return '/buyer';
  if (next.startsWith('/api') || next.startsWith('/admin')) return '/buyer';
  return next;
}
