/**
 * Minimal Gemini Live setup for the boot smoke test.
 *
 * No audio is sent and no generation happens: the probe only proves the relay
 * host can complete the Live handshake (and exposes a close code such as 1007
 * when it cannot).
 */
export function buildProbeSetup(model = 'models/gemini-4-live-translate') {
  return {
    setup: {
      model,
      generationConfig: {
        responseModalities: ['AUDIO'],
        translationConfig: {
          targetLanguageCode: 'en',
          echoTargetLanguage: true,
        },
      },
    },
  };
}

export function probeCloseState(code, reason) {
  return {
    state: 'closed',
    code: Number(code) || null,
    reason: String(reason || '')
      .replace(/key=[^&\s]+/gi, 'key=[redacted]')
      .slice(0, 160),
  };
}
