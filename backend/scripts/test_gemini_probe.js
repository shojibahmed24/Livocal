/**
 * Guards the generic translation boot probe (Phase 1 diagnostics).
 *
 * The probe sends no audio: it opens one session, waits for setupComplete and
 * records the close code so /health can prove whether 1007 is gone.
 *
 * Run: node scripts/test_gemini_probe.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  buildProbeSetup,
  probeCloseState,
} from '../services/translation/probe.js';

const setup = buildProbeSetup();
assert.equal(setup.setup.model, 'models/gemini-4-live-translate');
assert.deepEqual(setup.setup.generationConfig.responseModalities, ['AUDIO']);
assert.equal(
  setup.setup.generationConfig.translationConfig.targetLanguageCode,
  'en'
);
assert.equal(
  setup.setup.generationConfig.translationConfig.echoTargetLanguage,
  true
);

const closed = probeCloseState(1007, 'x'.repeat(300));
assert.equal(closed.state, 'closed');
assert.equal(closed.code, 1007);
assert.equal(closed.reason.length, 160);

const redacted = probeCloseState(1008, 'bad key=SECRET&x=1');
assert.equal(redacted.reason.includes('SECRET'), false);
assert.match(redacted.reason, /key=\[redacted\]/);

// The relay must wire the generic probe into startup and /health; the Gemini
// adapter owns the provider-specific probe setup.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.match(serverSource, /runTranslationProbe\(\)/);
assert.match(serverSource, /translationProbe,/);
assert.doesNotMatch(serverSource, /geminiProbe/);

const geminiSource = fs.readFileSync(
  new URL('../services/translation/providers/gemini.js', import.meta.url),
  'utf8'
);
assert.match(geminiSource, /buildProbeSetup/);

console.log('OK: generic translation boot probe and close state are valid.');
