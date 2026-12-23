import assert from 'node:assert/strict';
import { createTranslationProbeRunner } from '../services/translation/probe_runner.js';

function makeHarness({ resolveActiveProvider, logger } = {}) {
  const calls = { resolved: [], probe: [] };
  const runner = createTranslationProbeRunner({
    getFirestore: () => ({ name: 'db' }),
    resolveActiveProvider: async (options) => {
      calls.resolved.push(options);
      return resolveActiveProvider
        ? resolveActiveProvider(options, calls.resolved.length)
        : { provider: null, source: 'default' };
    },
    defaultModel: 'models/test-live',
    now: () => '2026-01-02T03:04:05.000Z',
    logger: logger || { warn() {} },
  });
  return { runner, calls };
}

{
  const { runner, calls } = makeHarness({
    resolveActiveProvider: () => ({
      provider: {
        id: 'gemini',
        async probe(options) {
          calls.probe.push(options);
          assert.equal(runner.getTranslationProbe().state, 'running');
          return { state: 'ok', at: '2026-01-02T04:00:00.000Z' };
        },
      },
    }),
  });
  assert.deepEqual(runner.getTranslationProbe(), { state: 'disabled' });
  const result = await runner.runTranslationProbe();
  assert.deepEqual(calls.resolved[0], { db: { name: 'db' }, fresh: true });
  assert.deepEqual(calls.probe[0], {
    model: 'models/test-live',
    env: process.env,
  });
  assert.deepEqual(result, {
    provider: 'gemini',
    state: 'ok',
    at: '2026-01-02T04:00:00.000Z',
  });
  assert.equal(runner.getTranslationProbe(), result);
}

{
  const { runner } = makeHarness({
    resolveActiveProvider: () => ({ provider: null }),
  });
  assert.deepEqual(await runner.runTranslationProbe(), {
    provider: null,
    state: 'no_key',
    at: '2026-01-02T03:04:05.000Z',
  });
}

{
  const { runner } = makeHarness({
    resolveActiveProvider: () => ({
      provider: { id: 'palabra' },
    }),
  });
  assert.deepEqual(await runner.runTranslationProbe(), {
    provider: 'palabra',
    state: 'configured',
    at: '2026-01-02T03:04:05.000Z',
  });
}

{
  const warnings = [];
  const { runner } = makeHarness({
    logger: { warn: (...args) => warnings.push(args) },
    resolveActiveProvider: () => ({
      provider: {
        id: 'gemini',
        async probe() {
          throw new Error(`bad key=SECRET&x=1 token=TOKEN`);
        },
      },
    }),
  });
  const result = await runner.runTranslationProbe();
  assert.equal(result.state, 'error');
  assert.equal(result.provider, null);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], '[TranslationProbe] failed:');
  assert.doesNotMatch(warnings[0][1], /SECRET|TOKEN/);
  assert.match(warnings[0][1], /key=\[redacted\]/);
  assert.match(warnings[0][1], /token=\[redacted\]/);
}

{
  let probeStarted;
  const probeStartedPromise = new Promise((resolve) => {
    probeStarted = resolve;
  });
  let releaseProbe;
  const providerProbeResult = new Promise((resolve) => {
    releaseProbe = resolve;
  });
  const { runner, calls } = makeHarness({
    resolveActiveProvider: (_options, callNumber) => {
      if (callNumber === 1) {
        return {
          provider: {
            id: 'gemini',
            async probe() {
              probeStarted();
              return providerProbeResult;
            },
          },
        };
      }
      return { provider: null };
    },
  });
  const first = runner.runTranslationProbe();
  await probeStartedPromise;
  const second = await runner.runTranslationProbe();
  assert.deepEqual(second, {
    provider: null,
    state: 'no_key',
    at: '2026-01-02T03:04:05.000Z',
  });
  releaseProbe({ state: 'stale' });
  assert.equal(await first, null);
  assert.equal(runner.getTranslationProbe().state, 'no_key');
  assert.equal(calls.resolved.length, 2);
}

console.log('translation probe runner checks passed');
