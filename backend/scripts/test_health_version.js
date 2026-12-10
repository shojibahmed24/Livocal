/**
 * Guards the deploy marker on the public health probe.
 *
 * Phase 1 verification needs to know which commit Render is actually running
 * before trusting a live Gemini handshake.
 *
 * Run: node scripts/test_health_version.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);

assert.match(
  source,
  /commit: process\.env\.RENDER_GIT_COMMIT/,
  '/health must report the deployed Render commit'
);

console.log('OK: /health reports the deployed commit.');
