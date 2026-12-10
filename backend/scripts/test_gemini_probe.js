/**
 * Guards the Gemini Live boot smoke test (Phase 1 diagnostics).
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

// The relay must actually wire the probe into startup and /health.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.match(serverSource, /runGeminiBootProbe\(\)/);
assert.match(serverSource, /geminiProbe,/);

console.log('OK: Gemini boot probe setup and close state are valid.');
