import dns from 'node:dns';

/**
 * Gemini Live rejects some hosting IPv6 ranges with WebSocket close 1007
 * ("User location is not supported"), while the same machine works over
 * IPv4. Prefer IPv4 for DNS lookups and pin the upstream socket to IPv4.
 */
export function preferIpv4Egress() {
  dns.setDefaultResultOrder('ipv4first');
}

export function geminiSocketOptions() {
  return { family: 4, autoSelectFamily: false };
}
