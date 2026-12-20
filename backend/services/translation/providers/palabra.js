/**
 * Palabra.ai speech-to-speech translation provider adapter.
 *
 * Speaks the generic translation-session contract over Palabra's WebSocket
 * streaming API: one upstream socket per call leg, 16 kHz PCM16 mono in,
 * 24 kHz PCM16 mono translated audio out. The relay keeps ownership of
 * app-facing frames, billing and call lifecycle.
 */
import crypto from 'node:crypto';

import { WebSocket } from 'ws';

import {
  APP_LANGUAGE_CODES,
  SAME_LANGUAGE_DIRECT_MESSAGE,
  isSameLanguageFamily,
} from '../app_languages.js';
import { palabraLanguage } from './palabra_languages.js';

const PALABRA_WS_URL = 'wss://streaming.palabra.ai/streaming-api';
const START_TIMEOUT_MS = 15000;
const AUDIO_CHUNK_BYTES = 10240;

const CAPACITY_ERROR_MESSAGE =
  'Translation capacity is full. The call continues with direct voice.';
const PROVIDER_ERROR_MESSAGE =
  'Translation provider error occurred. Please try again.';
const START_TIMEOUT_MESSAGE = 'Translation provider startup timed out.';

const PALABRA_SUPPORTED_CODES = APP_LANGUAGE_CODES.filter((code) =>
  Boolean(palabraLanguage(code))
);
const PALABRA_SUPPORTED_CODE_SET = new Set(PALABRA_SUPPORTED_CODES);

function resolveStartTimeoutMs(value) {
  const parsed =
    typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed > 0
    ? parsed
    : START_TIMEOUT_MS;
}

function isPalabraConfigured(env = process.env) {
  return Boolean(String(env?.PALABRA_API_KEY || '').trim());
}

function langLabel(lang) {
  return (
    String(lang?.englishName || lang?.name || lang?.code || '').trim() ||
    'this language'
  );
}

function buildStreamUrl({ baseUrl, apiKey }) {
  const base = String(baseUrl || PALABRA_WS_URL)
    .trim()
    .replace(/\/+$/, '');
  const randomHash = crypto.randomBytes(16).toString('hex');
  return `${base}/${randomHash}/v1/speech-to-speech/stream?token=${encodeURIComponent(
    apiKey
  )}`;
}

function buildSetTaskPayload({ sourceLanguage, targetLanguage }) {
  return {
    message_type: 'set_task',
    data: {
      input_stream: {
        content_type: 'audio',
        source: {
          type: 'ws',
          format: 'pcm_s16le',
          sample_rate: 16000,
          channels: 1,
        },
      },
      output_stream: {
        content_type: 'audio',
        target: {
          type: 'ws',
          format: 'pcm_s16le',
        },
      },
      pipeline: {
        transcription: {
          source_language: sourceLanguage,
          segment_confirmation_silence_threshold: 0.7,
          sentence_splitter: { enabled: true },
        },
        translations: [
          {
            target_language: targetLanguage,
            translate_partial_transcriptions: false,
            speech_generation: {},
          },
        ],
        translation_queue_configs: {
          global: {
            desired_queue_level_ms: 5000,
            max_queue_level_ms: 20000,
            auto_tempo: true,
            min_tempo: 1.15,
            max_tempo: 1.45,
          },
        },
        allowed_message_types: [
          'translated_transcription',
          'partial_transcription',
          'validated_transcription',
        ],
      },
    },
  };
}

function closeReasonText(reason) {
  if (!reason) return 'normal';
  const text = Buffer.isBuffer(reason) ? reason.toString('utf8') : String(reason);
  return text.replace(/(?:[?&])?token=[^&\s]+/gi, '[redacted]').slice(0, 160);
}

export class PalabraTranslationSession {
  constructor({
    fromLang,
    toLang,
    callbacks,
    env = process.env,
    wsBaseUrl,
    WebSocketImpl = WebSocket,
    startTimeoutMs,
  } = {}) {
    this.fromLang = fromLang || {};
    this.toLang = toLang || {};
    this.callbacks = callbacks || {};
    this.env = env || {};
    this.wsBaseUrl = wsBaseUrl;
    this.WebSocketImpl = WebSocketImpl || WebSocket;
    this.startTimeoutMs = resolveStartTimeoutMs(startTimeoutMs);

    this.ws = null;
    this.ready = false;
    this.started = false;
    this.closed = false;
    this.audioBuffer = Buffer.alloc(0);
    this.startTimer = null;
  }

  _invoke(name, ...args) {
    const fn = this.callbacks?.[name];
    if (typeof fn === 'function') fn(...args);
  }

  _isLive(ws) {
    return this.ws === ws && !this.closed;
  }

  _clearStartTimer() {
    if (this.startTimer) {
      clearTimeout(this.startTimer);
      this.startTimer = null;
    }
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

  _fail(ws, errorInfo) {
    if (!this._isLive(ws)) return;
    this.closed = true;
    this.ready = false;
    this.ws = null;
    this.audioBuffer = Buffer.alloc(0);
    this._clearStartTimer();
    this._disposeSocket(ws);
    this._invoke('onError', errorInfo);
  }

  _handleUpstreamError(ws, payload, data) {
    const parts = [
      data.desc,
      data.msg,
      data.message,
      data.code,
      payload.desc,
      payload.msg,
      payload.message,
      payload.code,
    ]
      .filter((value) => typeof value === 'string' || typeof value === 'number')
      .map(String);
    const isCapacity = /concurr|limit|quota|429/i.test(parts.join(' '));
    this._fail(
      ws,
      isCapacity
        ? { code: 'TRANSLATION_CAPACITY', message: CAPACITY_ERROR_MESSAGE }
        : { code: 'TRANSLATION_PROVIDER_ERROR', message: PROVIDER_ERROR_MESSAGE }
    );
  }

  _handleMessage(ws, payload, data) {
    const type = payload.message_type;

    if (type === 'task_status') {
      const readyEvent = ['started', 'updated', 'unchanged', 'resumed'].includes(
        data.event
      );
      if (
        data.command === 'set_task' &&
        data.task_status === 'running' &&
        readyEvent
      ) {
        if (this.ready) return;
        this.ready = true;
        this._clearStartTimer();
        this._invoke('onReady');
      }
      return;
    }

    if (type === 'output_audio_data') {
      const encoded = data.data;
      if (typeof encoded === 'string' && encoded.length > 0) {
        this._invoke('onAudio', Buffer.from(encoded, 'base64'));
      }
      return;
    }

    if (type === 'translated_transcription') {
      const text = data.transcription?.text;
      if (typeof text === 'string' && text.length > 0) {
        this._invoke('onTranscript', text);
      }
      return;
    }

    if (type === 'validated_transcription') {
      const text = data.transcription?.text;
      if (typeof text === 'string' && text.length > 0) {
        this._invoke('onSourceTranscript', text);
      }
      return;
    }

    if (type === 'partial_transcription') {
      const text = data.transcription?.text;
      if (typeof text === 'string' && text.length > 0) {
        this._invoke('onPartial', text);
      }
      return;
    }

    if (type === 'partial_translated_transcription') {
      // Optional partials are not forwarded to avoid duplicating finals.
      return;
    }

    if (type === 'error') {
      this._handleUpstreamError(ws, payload, data);
    }
  }

  async start() {
    if (this.started || this.closed) return;
    this.started = true;

    if (isSameLanguageFamily(this.fromLang?.code, this.toLang?.code)) {
      this.closed = true;
      this._invoke('onError', {
        code: 'LANG_UNSUPPORTED',
        message: SAME_LANGUAGE_DIRECT_MESSAGE,
      });
      return;
    }

    const apiKey = String(this.env?.PALABRA_API_KEY || '').trim();
    const source = palabraLanguage(this.fromLang?.code);
    const target = palabraLanguage(this.toLang?.code);

    if (!apiKey) {
      this.closed = true;
      this._invoke('onError', {
        code: 'TRANSLATION_PROVIDER_ERROR',
        message: 'Translation provider is not configured.',
      });
      return;
    }

    if (!source || !target) {
      this.closed = true;
      this._invoke('onError', {
        code: 'PALABRA_LANG_UNSUPPORTED',
        message: `Translation is not available for ${langLabel(
          this.fromLang
        )} ⇄ ${langLabel(
          this.toLang
        )}. Call continues with direct voice.`,
      });
      return;
    }

    const baseUrl = this.wsBaseUrl || this.env?.PALABRA_WS_URL || PALABRA_WS_URL;
    const url = buildStreamUrl({ baseUrl, apiKey });

    let ws;
    try {
      ws = new this.WebSocketImpl(url);
    } catch (_) {
      this.closed = true;
      this._invoke('onError', {
        code: 'TRANSLATION_PROVIDER_ERROR',
        message: PROVIDER_ERROR_MESSAGE,
      });
      return;
    }
    this.ws = ws;

    ws.on('open', () => {
      if (!this._isLive(ws)) return;
      const payload = buildSetTaskPayload({
        sourceLanguage: source.source,
        targetLanguage: target.target,
      });
      try {
        ws.send(JSON.stringify(payload));
      } catch (_) {
        this._fail(ws, {
          code: 'TRANSLATION_PROVIDER_ERROR',
          message: PROVIDER_ERROR_MESSAGE,
        });
      }
    });

    ws.on('message', (raw) => {
      if (!this._isLive(ws)) return;
      let payload;
      try {
        const text =
          typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf8');
        payload = JSON.parse(text);
      } catch (_) {
        return;
      }
      if (!payload || typeof payload !== 'object') return;

      let data = payload.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch (_) {
          data = {};
        }
      }
      if (!data || typeof data !== 'object') data = {};
      this._handleMessage(ws, payload, data);
    });

    ws.on('error', () => {
      // Never surface raw socket errors: they can contain the upstream URL/key.
      if (!this._isLive(ws)) return;
      this._fail(ws, {
        code: 'TRANSLATION_PROVIDER_ERROR',
        message: PROVIDER_ERROR_MESSAGE,
      });
    });

    ws.on('close', (code, reason) => {
      if (!this._isLive(ws)) return;
      this.closed = true;
      this.ready = false;
      this.ws = null;
      this.audioBuffer = Buffer.alloc(0);
      this._clearStartTimer();
      this._invoke('onClosed', {
        code: Number(code) || null,
        reason: closeReasonText(reason),
      });
    });

    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      if (this.closed || this.ready) return;
      const socket = this.ws;
      if (!socket) return;
      this._fail(socket, {
        code: 'TRANSLATION_PROVIDER_ERROR',
        message: START_TIMEOUT_MESSAGE,
      });
    }, this.startTimeoutMs);
    this.startTimer.unref?.();
  }

  sendAudio(buffer) {
    if (!this.ready || this.closed || buffer == null) return;
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const chunk = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (chunk.length === 0) return;

    this.audioBuffer = Buffer.concat([this.audioBuffer, chunk]);
    while (this.audioBuffer.length >= AUDIO_CHUNK_BYTES) {
      const frame = this.audioBuffer.subarray(0, AUDIO_CHUNK_BYTES);
      try {
        ws.send(
          JSON.stringify({
            message_type: 'input_audio_data',
            data: { data: frame.toString('base64') },
          })
        );
      } catch (_) {
        this._fail(ws, {
          code: 'TRANSLATION_PROVIDER_ERROR',
          message: PROVIDER_ERROR_MESSAGE,
        });
        return;
      }
      this.audioBuffer = this.audioBuffer.subarray(AUDIO_CHUNK_BYTES);
    }
  }

  stop() {
    if (this.closed) return;
    const ws = this.ws;
    this.closed = true;
    this.ready = false;
    this.ws = null;
    this.audioBuffer = Buffer.alloc(0);
    this._clearStartTimer();
    if (!ws) return;

    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(
          JSON.stringify({ message_type: 'end_task', data: { force: true } })
        );
      } catch (_) {}
    }
    this._disposeSocket(ws);
  }
}

function runProbe({ env = process.env } = {}) {
  return Promise.resolve({
    state: isPalabraConfigured(env) ? 'configured' : 'no_key',
    at: new Date().toISOString(),
  });
}

export const palabraProvider = {
  id: 'palabra',
  displayName: 'Palabra.ai',
  requiredEnv: ['PALABRA_API_KEY'],
  isConfigured(env = process.env) {
    return isPalabraConfigured(env);
  },
  sourceCode(code) {
    return palabraLanguage(code)?.source || '';
  },
  targetCode(code) {
    return palabraLanguage(code)?.target || '';
  },
  supportsCode(code) {
    const key = typeof code === 'string' ? code.trim() : '';
    return PALABRA_SUPPORTED_CODE_SET.has(key);
  },
  supportedCodes() {
    return [...PALABRA_SUPPORTED_CODES];
  },
  notes() {
    return (
      'Bangla is not supported as a translation target yet; ' +
      `${PALABRA_SUPPORTED_CODES.length} of ${APP_LANGUAGE_CODES.length} ` +
      'app languages translatable. Up to 10 concurrent streams per account ' +
      '(~5 two-way calls).'
    );
  },
  limits: { concurrentStreams: 10 },
  probe(options = {}) {
    return runProbe(options);
  },
  createSession(options = {}) {
    return new PalabraTranslationSession(options);
  },
};
