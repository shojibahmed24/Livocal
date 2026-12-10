/**
 * Guards the public privacy policy's voice-engine disclosure.
 *
 * The product translates calls with Gemini 4 Live Translate. Azure is
 * dormant/opt-in only, so the live policy must never name Azure as the primary
 * processor of user audio.
 *
 * Run: node scripts/test_privacy_provider_copy.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);

assert.match(
  source,
  /Voice-to-voice translation is performed by <strong>Google Gemini 4 Live Translate<\/strong>/,
  'privacy policy must name Gemini 4 Live Translate as the voice engine'
);
assert.match(
  source,
  /Microsoft Azure Speech is dormant and disabled by default/,
  'privacy policy must state that Azure is dormant'
);
assert.doesNotMatch(
  source,
  /Voice-to-voice translation is performed by <strong>Microsoft Azure Speech Translation<\/strong>/,
  'privacy policy must not name Azure as the primary voice engine'
);

console.log('OK: privacy policy names Gemini 4 Live Translate as the voice engine.');

// The Play Data Safety spec must match the same engine and the real 2FA model.
const dataSafety = fs.readFileSync(
  new URL('../../docs/DATA_SAFETY.md', import.meta.url),
  'utf8'
);
assert.match(dataSafety, /Gemini 4 Live Translate/);
assert.match(dataSafety, /TOTP/);
assert.doesNotMatch(
  dataSafety,
  /powered by Microsoft Azure Speech with a Google Gemini Live fallback/
);
assert.doesNotMatch(dataSafety, /Hardware-Backed PIN Protection/);

console.log('OK: Data Safety spec matches the Gemini-first/TOTP implementation.');
