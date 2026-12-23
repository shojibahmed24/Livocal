/** Provider-agnostic translation boot/health probe with generation guards. */

export function createTranslationProbeRunner({
  getFirestore,
  resolveActiveProvider,
  defaultModel,
  now = () => new Date().toISOString(),
  logger = console,
} = {}) {
  let translationProbe = { state: 'disabled' };
  let translationProbeGeneration = 0;

  async function runTranslationProbe() {
    const generation = ++translationProbeGeneration;
    translationProbe = {
      provider: translationProbe?.provider ?? null,
      state: 'running',
      at: now(),
    };
    try {
      const active = await resolveActiveProvider({
        db: getFirestore(),
        fresh: true,
      });
      if (generation !== translationProbeGeneration) return null;
      const provider = active.provider;

      if (!provider) {
        translationProbe = { provider: null, state: 'no_key', at: now() };
        return translationProbe;
      }

      if (typeof provider.probe === 'function') {
        const result =
          (await provider.probe({ model: defaultModel, env: process.env })) ||
          {};
        if (generation !== translationProbeGeneration) return null;
        translationProbe = {
          provider: provider.id,
          ...result,
          at: result.at || now(),
        };
        return translationProbe;
      }

      translationProbe = {
        provider: provider.id,
        state: 'configured',
        at: now(),
      };
      return translationProbe;
    } catch (err) {
      if (generation !== translationProbeGeneration) return null;
      const message = String(err?.message || 'probe failed')
        .replace(/key=[^&\s]+/gi, 'key=[redacted]')
        .replace(/token=[^&\s]+/gi, 'token=[redacted]')
        .slice(0, 160);
      logger.warn('[TranslationProbe] failed:', message);
      translationProbe = { provider: null, state: 'error', at: now() };
      return translationProbe;
    }
  }

  function getTranslationProbe() {
    return translationProbe;
  }

  return { runTranslationProbe, getTranslationProbe };
}
