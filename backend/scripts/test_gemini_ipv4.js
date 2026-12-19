/**
 * Guards the IPv4 egress workaround for Gemini Live 1007.
 *
 * Google's edge geolocates some hosting IPv6 ranges as unsupported even when
 * the same machine reaches Gemini fine over IPv4. Provider adapters must pin
 * their upstream socket to IPv4 and the server must prefer IPv4 for DNS
 * lookups.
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

// The relay must prefer IPv4 at startup; the Gemini adapter must own the
// socket workaround for its upstream connection.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.match(serverSource, /preferIpv4Egress\(\);/);
assert.doesNotMatch(
  serverSource,
  /geminiSocketOptions/,
  'upstream socket options belong to the Gemini provider adapter'
);

const geminiSource = fs.readFileSync(
  new URL('../services/translation/providers/gemini.js', import.meta.url),
  'utf8'
);
assert.match(
  geminiSource,
  /new\s+(?:this\.)?WebSocket(?:Impl)?\([^;\n]*geminiSocketOptions\(\)\)/,
  'Gemini provider must open its upstream WebSocket with geminiSocketOptions()'
);

console.log('OK: Gemini Live transport prefers IPv4.');
