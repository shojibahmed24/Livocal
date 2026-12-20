/**
 * Gemini 4 Live Translate provider adapter.
 *
 * Moves the relay's inline Gemini Live session, interpreter prompt and boot
 * probe into a provider module that speaks the generic translation-session
 * contract. The relay keeps ownership of app-facing frames, billing and call
 * lifecycle; this module only talks to Gemini upstream.
 */
import { WebSocket } from 'ws';

import {
  APP_LANGUAGE_CODES,
  SAME_LANGUAGE_DIRECT_MESSAGE,
  isSameLanguageFamily,
} from '../app_languages.js';
import {
  GEMINI_TRANSLATE_LANGUAGES,
  geminiLanguageCode,
} from '../languages.js';
import { buildProbeSetup, probeCloseState } from '../probe.js';
import { geminiSocketOptions } from '../transport.js';

export const DEFAULT_MODEL = 'models/gemini-4-live-translate';
export const DEFAULT_VOICE = 'Aoede';

const GEMINI_WS_URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const PROBE_TIMEOUT_MS = 15000;

const GEMINI_SUPPORTED_CODES = APP_LANGUAGE_CODES.filter((code) => {
  const target = geminiLanguageCode(code);
  return Boolean(target) && GEMINI_TRANSLATE_LANGUAGES.has(target);
});
const GEMINI_SUPPORTED_CODE_SET = new Set(GEMINI_SUPPORTED_CODES);

const SAFE_LANG_CODE_REGEX = /^[a-zA-Z]{2,4}(-[a-zA-Z0-9]{2,4})?$/;
const SAFE_NAME_REGEX = /^[a-zA-Z0-9\s()/\-]{2,40}$/;
const DEFAULT_LANG_B = {
  code: 'en',
  englishName: 'English',
  nativeName: 'English',
  speechStyleHint: '',
};

/**
 * Sanitizes language descriptors to prevent prompt injection and prototype
 * pollution. Mirrors the relay's original sanitizeLanguage() constraints.
 */
function sanitizeLanguage(lang, fallback = DEFAULT_LANG_B) {
  if (!lang) return fallback;
  if (typeof lang === 'string') {
    const code = lang.trim();
    if (SAFE_LANG_CODE_REGEX.test(code)) {
      return { code, englishName: code, nativeName: code, speechStyleHint: '' };
    }
    return fallback;
  }
  if (typeof lang === 'object' && lang !== null) {
    const code =
      typeof lang.code === 'string' && SAFE_LANG_CODE_REGEX.test(lang.code.trim())
        ? lang.code.trim()
        : fallback.code;
    const rawEnglish =
      typeof lang.englishName === 'string'
        ? lang.englishName.trim()
        : typeof lang.name === 'string'
          ? lang.name.trim()
          : '';
    const englishName =
      rawEnglish.length > 0 &&
      !/[\r\n\t\u2028\u2029]/.test(rawEnglish) &&
      SAFE_NAME_REGEX.test(rawEnglish)
        ? rawEnglish
        : fallback.englishName;
    const rawNative =
      typeof lang.nativeName === 'string'
        ? lang.nativeName.replace(/[\r\n\t]/g, ' ').trim()
        : '';
    const nativeName =
      rawNative.length > 0 &&
      rawNative.length <= 40 &&
      !/[{}[\]<>]/.test(rawNative)
        ? rawNative
        : fallback.nativeName;
    const rawHint =
      typeof lang.speechStyleHint === 'string'
        ? lang.speechStyleHint.replace(/[\r\n\t]/g, ' ').trim()
        : '';
    const speechStyleHint =
      rawHint.length > 0 &&
      rawHint.length <= 80 &&
      /^[a-zA-Z0-9\s()/\-]+$/.test(rawHint)
        ? rawHint
        : fallback.speechStyleHint || '';

    return { code, englishName, nativeName, speechStyleHint };
  }
  return fallback;
}

/** Builds the strict, low-latency simultaneous voice interpreter prompt. */
export function buildInterpreterPrompt(targetLang) {
  const target = sanitizeLanguage(targetLang, DEFAULT_LANG_B);
  return `
SYSTEM ROLE: REAL-TIME VOICE INTERPRETER.

Translate every utterance you hear into ${target.englishName} (${target.nativeName}) and speak only that translation.
- Never answer questions, never add commentary or meta text.
- Keep names, numbers and the speaker's tone intact.
- If the speech is already in ${target.englishName}, repeat it naturally (passthrough).
- Stay completely silent for background noise or silence.
`.trim();
}

function buildSetupPayload({ model, voice, targetCode, toLang }) {
  return {
    setup: {
      model,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voice,
            },
          },
        },
        // Required by gemini-4-live-translate. Each session carries one
        // speaker, so the target is always the peer's language: the
        // translated audio is forwarded to that peer.
        translationConfig: {
          targetLanguageCode: targetCode,
          echoTargetLanguage: true,
        },
      },
      systemInstruction: {
        parts: [{ text: buildInterpreterPrompt(toLang) }],
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  };
}

function redactKeyTokens(value) {
  return String(value || '').replace(/(?:[?&])?key=[^&\s]+/gi, '[redacted]');
}

function safeErrorMessage(err) {
  const raw = err && typeof err === 'object' ? err.message : err;
  const text = redactKeyTokens(String(raw || '').trim());
  return text
    ? text.slice(0, 200)
    : 'Translation service error occurred. Please try again.';
}

function closeReasonText(reason) {
  if (!reason) return 'normal';
  const text = Buffer.isBuffer(reason) ? reason.toString('utf8') : String(reason);
  return redactKeyTokens(text).slice(0, 160);
}

function trimValue(value, fallback) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || fallback;
}

export class GeminiTranslationSession {
  constructor({
    fromLang,
    toLang,
    voice,
    model,
    callbacks,
    env = process.env,
    WebSocketImpl = WebSocket,
  } = {}) {
    this.fromLang = fromLang || {};
    this.toLang = toLang || {};
    this.callbacks = callbacks || {};
    this.env = env || {};
    const envVoice =
      typeof this.env.DEFAULT_VOICE === 'string'
        ? this.env.DEFAULT_VOICE.trim()
        : '';
    this.voice = trimValue(voice, envVoice || DEFAULT_VOICE);
    this.model = trimValue(model, DEFAULT_MODEL);
    this.WebSocketImpl = WebSocketImpl || WebSocket;

    this.ws = null;
    this.started = false;
    this.stopped = false;
    this.finished = false;
    this.ready = false;
  }

  _invoke(name, ...args) {
    const fn = this.callbacks?.[name];
    if (typeof fn === 'function') fn(...args);
  }

  _isLive(ws) {
    return this.ws === ws && !this.stopped && !this.finished;
  }

  _disposeSocket(ws) {
    // Drop callbacks first so a closing socket cannot emit late events, then
    // keep an inert error listener so teardown never throws unhandled.
    try {
      ws.removeAllListeners?.();
    } catch (_) {}
    try {
      ws.on?.('error', () => {});
    } catch (_) {}
    try {
      ws.close();
    } catch (_) {}
  }

  _langName(lang) {
    return (
      String(lang?.englishName || lang?.name || lang?.code || '').trim() ||
      'this language'
    );
  }

  _fail(ws, err) {
    if (!this._isLive(ws)) return;
    this.finished = true;
    this.ready = false;
    this.ws = null;
    this._disposeSocket(ws);
    this._invoke('onError', {
      code: 'GEMINI_UPSTREAM_ERROR',
      message: safeErrorMessage(err),
    });
  }

  async start() {
    if (this.started || this.stopped) return;
    this.started = true;

    if (isSameLanguageFamily(this.fromLang?.code, this.toLang?.code)) {
      this.finished = true;
      this._invoke('onError', {
        code: 'LANG_UNSUPPORTED',
        message: SAME_LANGUAGE_DIRECT_MESSAGE,
      });
      return;
    }

    const apiKey = String(this.env?.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      this.finished = true;
      this._invoke('onError', {
        code: 'TRANSLATION_UNAVAILABLE',
        message: 'Translation is not available right now.',
      });
      return;
    }

    const sourceCode = geminiLanguageCode(this.fromLang?.code);
    const targetCode = geminiLanguageCode(this.toLang?.code);
    if (!sourceCode || !targetCode) {
      this.finished = true;
      this._invoke('onError', {
        code: 'LANG_UNSUPPORTED',
        message: `Translation is not available for ${this._langName(
          this.fromLang
        )} ⇄ ${this._langName(
          this.toLang
        )}. Call continues with direct voice.`,
      });
      return;
    }

    const url = `${GEMINI_WS_URL}?key=${encodeURIComponent(apiKey)}`;
    let ws;
    try {
      ws = new this.WebSocketImpl(url, geminiSocketOptions());
    } catch (_) {
      this.finished = true;
      this._invoke('onError', {
        code: 'TRANSLATION_PROVIDER_ERROR',
        message: 'Failed to establish connection with translation service.',
      });
      return;
    }
    this.ws = ws;

    ws.on('open', () => {
      if (!this._isLive(ws)) return;
      const payload = buildSetupPayload({
        model: this.model,
        voice: this.voice,
        targetCode,
        toLang: this.toLang,
      });
      try {
        ws.send(JSON.stringify(payload));
      } catch (err) {
        this._fail(ws, err);
      }
    });

    ws.on('message', (geminiData) => {
      if (!this._isLive(ws)) return;
      let resp;
      try {
        const raw =
          typeof geminiData === 'string'
            ? geminiData
            : Buffer.from(geminiData).toString('utf8');
        resp = JSON.parse(raw);
      } catch (_) {
        return;
      }
      if (!resp || typeof resp !== 'object') return;

      if (resp.setupComplete) {
        if (this.ready) return;
        this.ready = true;
        this._invoke('onReady');
        return;
      }

      const sc = resp.serverContent;
      if (!sc || typeof sc !== 'object') return;

      if (sc.interrupted) {
        this._invoke('onInterrupted');
        if (!this._isLive(ws)) return;
      }

      // Live Translate returns transcripts on serverContent, not on
      // modelTurn parts. The relay decides whether to forward input
      // transcripts (standalone demos only).
      if (sc.inputTranscription?.text) {
        this._invoke('onSourceTranscript', sc.inputTranscription.text);
        if (!this._isLive(ws)) return;
      }

      if (sc.outputTranscription?.text) {
        this._invoke('onTranscript', sc.outputTranscription.text);
        if (!this._isLive(ws)) return;
      }

      const parts = sc.modelTurn?.parts;
      if (Array.isArray(parts)) {
        for (const part of parts) {
          if (!this._isLive(ws)) return;
          const inline = part?.inlineData;
          if (
            inline &&
            typeof inline.mimeType === 'string' &&
            inline.mimeType.startsWith('audio/pcm') &&
            typeof inline.data === 'string' &&
            inline.data.length > 0
          ) {
            // Translated audio output (24 kHz PCM16), decoded for the relay.
            this._invoke('onAudio', Buffer.from(inline.data, 'base64'));
          }
        }
      }
    });

    ws.on('error', (err) => {
      this._fail(ws, err);
    });

    ws.on('close', (code, reason) => {
      if (!this._isLive(ws)) return;
      this.finished = true;
      this.ready = false;
      this.ws = null;
      this._invoke('onClosed', {
        code: Number(code) || null,
        reason: closeReasonText(reason),
      });
    });
  }

  sendAudio(buffer) {
    if (!this.ready || this.stopped || this.finished || buffer == null) return;
    const ws = this.ws;
    if (!ws || ws.readyState !== 1) return;
    const audio = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const frame = {
      realtimeInput: {
        audio: {
          mimeType: 'audio/pcm;rate=16000',
          data: audio.toString('base64'),
        },
      },
    };
    try {
      ws.send(JSON.stringify(frame));
    } catch (_) {}
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.finished = true;
    this.ready = false;
    const ws = this.ws;
    this.ws = null;
    if (ws) this._disposeSocket(ws);
  }
}

function runProbe({ model, env = process.env, WebSocketImpl = WebSocket } = {}) {
  const now = () => new Date().toISOString();

  if (env?.GEMINI_BOOT_PROBE === 'false') {
    return Promise.resolve({ state: 'disabled', at: now() });
  }

  const apiKey = String(env?.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return Promise.resolve({ state: 'no_key', at: now() });
  }

  const probeModel = trimValue(model, DEFAULT_MODEL);
  const url = `${GEMINI_WS_URL}?key=${encodeURIComponent(apiKey)}`;

  return new Promise((resolve) => {
    let settled = false;
    let ws = null;
    let timer = null;

    const settle = (result, closeSocket = true) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (closeSocket && ws) {
        try {
          ws.removeAllListeners?.();
        } catch (_) {}
        try {
          ws.on?.('error', () => {});
        } catch (_) {}
        try {
          ws.close();
        } catch (_) {}
      }
      resolve({ ...result, at: now() });
    };

    try {
      ws = new WebSocketImpl(url, geminiSocketOptions());
    } catch (_) {
      settle({ state: 'error' }, false);
      return;
    }

    timer = setTimeout(() => settle({ state: 'timeout' }), PROBE_TIMEOUT_MS);
    timer.unref?.();

    ws.on('open', () => {
      if (settled) return;
      try {
        ws.send(JSON.stringify(buildProbeSetup(probeModel)));
      } catch (_) {
        settle({ state: 'error' });
      }
    });

    ws.on('message', (raw) => {
      if (settled) return;
      try {
        const text =
          typeof raw === 'string'
            ? raw
            : Buffer.from(raw).toString('utf8');
        const resp = JSON.parse(text);
        if (resp?.setupComplete) settle({ state: 'ready' });
      } catch (_) {}
    });

    ws.on('close', (code, reason) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const reasonText = reason
        ? Buffer.isBuffer(reason)
          ? reason.toString('utf8')
          : String(reason)
        : '';
      resolve({
        ...probeCloseState(code, reasonText),
        at: now(),
      });
    });

    ws.on('error', () => {
      // Never surface raw socket errors: they can contain the upstream URL/key.
      settle({ state: 'error' });
    });
  });
}

export const geminiProvider = {
  id: 'gemini',
  displayName: 'Google Gemini',
  requiredEnv: ['GEMINI_API_KEY'],
  isConfigured(env = process.env) {
    return Boolean(String(env?.GEMINI_API_KEY || '').trim());
  },
  sourceCode(code) {
    return geminiLanguageCode(code);
  },
  targetCode(code) {
    return geminiLanguageCode(code);
  },
  supportsCode(code) {
    return GEMINI_SUPPORTED_CODE_SET.has(code);
  },
  supportedCodes() {
    return [...GEMINI_SUPPORTED_CODES];
  },
  notes() {
    return (
      `Gemini 4 Live Translate covers ${GEMINI_SUPPORTED_CODES.length} of ` +
      `${APP_LANGUAGE_CODES.length} app languages ` +
      `(${GEMINI_TRANSLATE_LANGUAGES.size} BCP-47 target codes). ` +
      'Assamese, Odia, Pashto and Yoruba stay on direct voice.'
    );
  },
  limits: {},
  probe(options = {}) {
    return runProbe(options);
  },
  createSession(options = {}) {
    return new GeminiTranslationSession(options);
  },
};
