import assert from 'node:assert/strict';
import { isCloudflareIp } from '../services/cloudflare_ips.js';

assert.equal(isCloudflareIp('173.245.48.12'), true);
assert.equal(isCloudflareIp('104.16.0.1'), true);
assert.equal(isCloudflareIp('2606:4700::1'), true);
assert.equal(isCloudflareIp('::ffff:104.16.0.1'), true);

assert.equal(isCloudflareIp('8.8.8.8'), false);
assert.equal(isCloudflareIp('127.0.0.1'), false);
assert.equal(isCloudflareIp('203.0.113.77'), false);
assert.equal(isCloudflareIp(''), false);
assert.equal(isCloudflareIp(null), false);

console.log('cloudflare IP checks passed');
