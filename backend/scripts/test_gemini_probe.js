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
const probeRunnerSource = fs.readFileSync(
  new URL('../services/translation/probe_runner.js', import.meta.url),
  'utf8'
);
assert.match(serverSource, /runTranslationProbe\(\)/);
assert.match(serverSource, /getTranslationProbe\(\)/);
assert.match(serverSource, /createTranslationProbeRunner/);
assert.doesNotMatch(serverSource, /geminiProbe/);

// Probe generations: a superseded probe must not overwrite a newer result,
// and the shared state must move to `running` while a probe is in flight.
assert.match(
  probeRunnerSource,
  /let translationProbeGeneration = 0;/,
  'probe runner must track a translation probe generation'
);
const probeBlockMatch = probeRunnerSource.match(
  /async function runTranslationProbe\(\) \{[\s\S]*?\r?\n  \}/
);
assert.ok(probeBlockMatch, 'runTranslationProbe must be defined');
const probeBlock = probeBlockMatch[0];
assert.ok(
  probeBlock.indexOf('const generation = ++translationProbeGeneration;') >= 0,
  'probe must bump the generation at start'
);
assert.match(
  probeBlock,
  /translationProbe = \{\s*provider: translationProbe\?\.provider \?\? null,\s*state: 'running',\s*at: now\(\),\s*\};/,
  'probe must publish a running state immediately'
);
const resolveAwait = probeBlock.indexOf('await resolveActiveProvider(');
const providerProbeAwait = probeBlock.indexOf('await provider.probe(');
const resolveGuard = probeBlock.indexOf(
  'if (generation !== translationProbeGeneration) return null;',
  resolveAwait
);
assert.ok(resolveAwait >= 0, 'probe must resolve the active provider');
assert.ok(providerProbeAwait > resolveAwait, 'probe must call provider.probe');
assert.ok(
  resolveGuard > resolveAwait && resolveGuard < providerProbeAwait,
  'probe must re-check its generation after resolving the provider'
);
const probeGuard = probeBlock.indexOf(
  'if (generation !== translationProbeGeneration) return null;',
  providerProbeAwait
);
assert.ok(
  probeGuard > providerProbeAwait &&
    probeGuard < probeBlock.indexOf('provider: provider.id', providerProbeAwait),
  'probe must re-check its generation after the provider probe await'
);
const catchIndex = probeBlock.indexOf('} catch (err) {');
const catchGuard = probeBlock.indexOf(
  'if (generation !== translationProbeGeneration) return null;',
  catchIndex
);
assert.ok(catchIndex >= 0, 'probe must keep its catch path');
assert.ok(
  catchGuard > catchIndex &&
    catchGuard < probeBlock.indexOf("state: 'error'", catchIndex),
  'probe catch path must only overwrite the current generation'
);
assert.ok(
  catchGuard < probeBlock.indexOf("logger.warn('[TranslationProbe] failed:'", catchIndex),
  'superseded probe failures must return before logging a stale warning'
);
assert.ok(
  (probeBlock.match(
    /if \(generation !== translationProbeGeneration\) return null;/g
  ) || []).length >= 3,
  'probe must guard every await and the catch path'
);

// Health detail exposes the current probe state alongside provider status.
const healthDetailSource = fs.readFileSync(
  new URL('../services/health/detail.js', import.meta.url),
  'utf8'
);
const healthDetailMatch = healthDetailSource.match(
  /async function buildHealthDetail\(\) \{[\s\S]*?\r?\n  \}/
);
assert.ok(healthDetailMatch, 'buildHealthDetail must be defined');
assert.match(serverSource, /createHealthDetailBuilder/);
const translationDetailMatch = healthDetailMatch[0].match(
  /translation: \{[\s\S]*?\r?\n      \},/
);
assert.ok(
  translationDetailMatch,
  'buildHealthDetail must include the translation block'
);
assert.match(
  translationDetailMatch[0],
  /probe: getTranslationProbe\(\),/,
  'health detail translation block must expose the translation probe'
);

const geminiSource = fs.readFileSync(
  new URL('../services/translation/providers/gemini.js', import.meta.url),
  'utf8'
);
assert.match(geminiSource, /buildProbeSetup/);

console.log('OK: generic translation boot probe and close state are valid.');
