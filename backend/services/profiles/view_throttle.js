/**
 * Bounded, per-IP throttle for anonymous public profile view counting.
 * Keeps the map at `maxEntries` so spoofed IPs cannot grow memory unbounded.
 */
export function createProfileViewThrottle({
  windowMs = 10 * 60 * 1000,
  maxEntries = 5000,
} = {}) {
  const seen = new Map();

  return function shouldCountProfileView(ip, nowMs = Date.now()) {
    if (!ip) return false;
    const last = seen.get(ip) || 0;
    if (nowMs - last <= windowMs) return false;
    seen.set(ip, nowMs);
    if (seen.size > maxEntries) {
      const cutoff = nowMs - windowMs;
      for (const [key, at] of seen) {
        if (at <= cutoff) seen.delete(key);
      }
      while (seen.size > maxEntries) {
        const oldest = seen.keys().next().value;
        if (oldest === undefined) break;
        seen.delete(oldest);
      }
    }
    return true;
  };
}

export const shouldCountProfileView = createProfileViewThrottle();
