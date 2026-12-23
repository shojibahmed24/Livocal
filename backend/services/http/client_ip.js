import { isCloudflareIp } from '../cloudflare_ips.js';

/**
 * Resolve the public client IP used for rate limiting and audit logs.
 *
 * Cloudflare sits in front of Render. Prefer its connecting-IP header only
 * when the TCP peer is actually a Cloudflare edge address; otherwise use
 * the first X-Forwarded-For hop and finally the socket/Express address.
 */
export function requestClientIp(req) {
  const remote = String(req.socket?.remoteAddress || '').replace(
    /^::ffff:/,
    ''
  );
  const cf = String(req.headers?.['cf-connecting-ip'] || '').trim();
  if (cf && isCloudflareIp(remote)) return cf;
  const forwarded = String(req.headers?.['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || remote || String(req.ip || 'unknown');
}
