/**
 * Guards the IPv4 egress workaround for Gemini Live 1007.
 *
 * Google's edge geolocates some hosting IPv6 ranges as unsupported even when
 * the same machine reaches Gemini fine over IPv4. Live calls must pin the
 * upstream socket to IPv4 and the server must prefer IPv4 for DNS lookups.
 *
 * Run: node scripts/test_gemini_ipv4.js
 */
import assert from 'node:assert/strict';
import dns from 'node:dns';
import fs from 'node:fs';

import {
  geminiSocketOptions,
  preferIpv4Egress,
} from '../services/translation/transport.js';

preferIpv4Egress();

assert.deepEqual(geminiSocketOptions(), {
  family: 4,
  autoSelectFamily: false,
});

if (typeof dns.getDefaultResultOrder === 'function') {
  assert.equal(dns.getDefaultResultOrder(), 'ipv4first');
}

// The relay must actually use the workaround on its upstream socket.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.match(serverSource, /preferIpv4Egress\(\);/);
assert.match(serverSource, /new WebSocket\(geminiUrl, geminiSocketOptions\(\)\)/);

console.log('OK: Gemini Live transport prefers IPv4.');
