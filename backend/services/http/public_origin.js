/** Absolute public origin used for links handed to users. */

export function createPublicOrigin({
  canonicalOrigin,
  getConfiguredOrigin = () => process.env.PUBLIC_ORIGIN,
} = {}) {
  return function publicOrigin(req) {
    // Never trust the request Host header for canonical/OG/share links: use the
    // configured public origin so a spoofed Host cannot poison links or caches.
    const configured = String(getConfiguredOrigin() || '').trim();
    if (configured) return configured.replace(/\/+$/, '');
    return canonicalOrigin;
  };
}
