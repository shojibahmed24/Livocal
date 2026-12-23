import assert from 'node:assert/strict';
import { isCloudflareIp } from '../services/cloudflare_ips.js';
import { requestClientIp } from '../services/http/client_ip.js';

assert.equal(isCloudflareIp('173.245.48.12'), true);
assert.equal(isCloudflareIp('104.16.0.1'), true);
assert.equal(isCloudflareIp('2606:4700::1'), true);
assert.equal(isCloudflareIp('::ffff:104.16.0.1'), true);

assert.equal(isCloudflareIp('8.8.8.8'), false);
assert.equal(isCloudflareIp('127.0.0.1'), false);
assert.equal(isCloudflareIp('203.0.113.77'), false);
assert.equal(isCloudflareIp(''), false);
assert.equal(isCloudflareIp(null), false);

assert.equal(
  requestClientIp({
    socket: { remoteAddress: '::ffff:104.16.0.1' },
    headers: { 'cf-connecting-ip': '203.0.113.5' },
  }),
  '203.0.113.5',
  'trusts Cloudflare connecting-IP only from a Cloudflare edge'
);
assert.equal(
  requestClientIp({
    socket: { remoteAddress: '8.8.8.8' },
    headers: {
      'cf-connecting-ip': '203.0.113.5',
      'x-forwarded-for': '198.51.100.9, 10.0.0.1',
    },
  }),
  '198.51.100.9',
  'direct clients cannot spoof Cloudflare header; uses first forwarded IP'
);
assert.equal(
  requestClientIp({
    socket: { remoteAddress: '8.8.8.8' },
    headers: { 'cf-connecting-ip': '203.0.113.5' },
  }),
  '8.8.8.8',
  'spoofed CF header without XFF falls back to TCP peer'
);
assert.equal(
  requestClientIp({
    socket: { remoteAddress: '::ffff:198.51.100.7' },
    headers: {},
  }),
  '198.51.100.7',
  'maps IPv4-mapped IPv6 remote address'
);
assert.equal(
  requestClientIp({ socket: {}, headers: {}, ip: '192.0.2.44' }),
  '192.0.2.44',
  'falls back to Express ip'
);

console.log('cloudflare IP checks passed');
