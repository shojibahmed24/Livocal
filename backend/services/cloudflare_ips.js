import net from 'node:net';

// Cloudflare edge ranges (https://www.cloudflare.com/ips/). Re-check when
// Cloudflare publishes changes; 2026-12 set.
const V4 = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
];

const V6 = [
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
];

const blockList = new net.BlockList();
for (const cidr of V4) {
  const [address, prefix] = cidr.split('/');
  blockList.addSubnet(address, Number(prefix), 'ipv4');
}
for (const cidr of V6) {
  const [address, prefix] = cidr.split('/');
  blockList.addSubnet(address, Number(prefix), 'ipv6');
}

/** True only for a directly connected Cloudflare edge address. */
export function isCloudflareIp(remoteAddress) {
  let ip = String(remoteAddress || '').trim();
  if (!ip) return false;
  if (ip.startsWith('::ffff:')) ip = ip.slice('::ffff:'.length);
  const type = ip.includes(':') ? 'ipv6' : 'ipv4';
  try {
    return blockList.check(ip, type);
  } catch (_) {
    return false;
  }
}
