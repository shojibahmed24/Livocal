/**
 * Soniox speech-to-speech translation provider adapter.
 *
 * Speaks the generic translation-session contract over two Soniox WebSocket
 * APIs: STT with one-way translation (16 kHz PCM16 mono binary audio in) and
 * TTS (24 kHz PCM16 mono audio out). The relay keeps ownership of app-facing
 * frames, billing and call lifecycle.
 */
import crypto from 'node:crypto';

import { WebSocket } from 'ws';

import {
  APP_LANGUAGE_CODES,
  SAME_LANGUAGE_DIRECT_MESSAGE,
  isSameLanguageFamily,
} from '../app_languages.js';
import { SONIOX_SUPPORTED_CODES, sonioxLanguage } from './soniox_languages.js';

const DEFAULT_STT_URL = 'wss://stt-rt.soniox.com/transcribe-websocket';
const DEFAULT_TTS_URL = 'wss://tts-rt.soniox.com/tts-websocket';
const DEFAULT_STT_MODEL = 'stt-rt-v6';
const DEFAULT_TTS_MODEL = 'tts-rt-v2';
const DEFAULT_VOICE = 'Adrian';
const DEFAULT_ENDPOINT_LATENCY_LEVEL = 2;
const DEFAULT_ENDPOINT_SENSITIVITY = 0.3;
const DEFAULT_MAX_ENDPOINT_DELAY_MS = 1500;
const DEFAULT_START_TIMEOUT_MS = 15000;
const STT_PING_INTERVAL_MS = 5000;
const TTS_KEEPALIVE_INTERVAL_MS = 20000;
const CLOSE_REASON_MAX_LENGTH = 160;

const CAPACITY_ERROR_MESSAGE =
  'Translation capacity is full. The call continues with direct voice.';
const PROVIDER_ERROR_MESSAGE =
  'Translation provider error occurred. Please try again.';
const START_TIMEOUT_MESSAGE = 'Translation provider startup timed out.';

const SONIOX_SUPPORTED_CODE_SET = new Set(SONIOX_SUPPORTED_CODES);
const TOKEN_LANGUAGE_ALIASES = {
  fil: 'tl',
  nb: 'no',
  iw: 'he',
  in: 'id',
  jw: 'jv',
};
const CAPACITY_ERROR_TYPES = new Set([
  'organization_balance_exhausted',
  'organization_monthly_budget_exhausted',
  'project_monthly_budget_exhausted',
  'limit_exceeded',
  'max_concurrent_connections_reached',
]);

const capacityErrorInfo = () => ({
  code: 'TRANSLATION_CAPACITY',
  message: CAPACITY_ERROR_MESSAGE,
});
const providerErrorInfo = () => ({
  code: 'TRANSLATION_PROVIDER_ERROR',
  message: PROVIDER_ERROR_MESSAGE,
});

function isSonioxConfigured(env = process.env) {
  return Boolean(String(env?.SONIOX_API_KEY || '').trim());
}

function envText(value, fallback) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || fallback;
}

function parseBoundedNumber(value, { min, max, fallback, integer = false }) {
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return fallback;
    text = String(value);
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    return fallback;
  }
  const pattern = integer ? /^[+-]?\d+$/ : /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
  if (!pattern.test(text)) return fallback;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  if (integer && !Number.isSafeInteger(parsed)) return fallback;
  return parsed;
}

function resolvePositiveMs(value, fallback) {
  const parsed =
    typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed > 0
    ? parsed
    : fallback;
}

function resolveStartTimeoutMs(value) {
  return resolvePositiveMs(value, DEFAULT_START_TIMEOUT_MS);
}

function tokenLanguageBase(code) {
  if (typeof code !== 'string') return '';
  const base = code.trim().toLowerCase().split('-')[0];
  if (!base) return '';
  return Object.prototype.hasOwnProperty.call(TOKEN_LANGUAGE_ALIASES, base)
    ? TOKEN_LANGUAGE_ALIASES[base]
    : base;
}

function tokenMatchesTargetLanguage(language, targetIso) {
  if (typeof language !== 'string' || language.trim() === '') return true;
  const tokenBase = tokenLanguageBase(language);
  const targetBase = tokenLanguageBase(targetIso);
  if (!tokenBase || !targetBase) return false;
  return tokenBase === targetBase;
}

/** Builds the first STT WebSocket JSON config message. */
export function buildSttConfig({
  sourceLanguage,
  targetLanguage,
  model = DEFAULT_STT_MODEL,
  endpointLatencyLevel = DEFAULT_ENDPOINT_LATENCY_LEVEL,
  endpointSensitivity = DEFAULT_ENDPOINT_SENSITIVITY,
  maxEndpointDelayMs = DEFAULT_MAX_ENDPOINT_DELAY_MS,
}) {
  return {
    model,
    audio_format: 'pcm_s16le',
    sample_rate: 16000,
    num_channels: 1,
    language_hints: [sourceLanguage],
    translation: { type: 'one_way', target_language: targetLanguage },
    enable_endpoint_detection: true,
    endpoint_latency_adjustment_level: endpointLatencyLevel,
    endpoint_sensitivity: endpointSensitivity,
    max_endpoint_delay_ms: maxEndpointDelayMs,
  };
}

/** Builds the per-utterance TTS stream config message. */
export function buildTtsConfig({
  streamId,
  language,
  model = DEFAULT_TTS_MODEL,
  voice = DEFAULT_VOICE,
}) {
  return {
    model,
    language,
    voice,
    audio_format: 'pcm_s16le',
    sample_rate: 24000,
    stream_id: streamId,
  };
}

function isPresent(value) {
  return (
    value !== undefined &&
    value !== null &&
    (typeof value !== 'string' || value.trim() !== '')
  );
}

function hasUpstreamError(payload) {
  return Boolean(
    payload &&
      (isPresent(payload.error_code) ||
        isPresent(payload.error_type) ||
        isPresent(payload.error_message))
  );
}

function mapUpstreamError(payload) {
  const numericCode = Number(payload?.error_code);
  const errorType =
    typeof payload?.error_type === 'string'
      ? payload.error_type.trim().toLowerCase()
      : '';
  const isCapacity =
    numericCode === 402 ||
    numericCode === 429 ||
    CAPACITY_ERROR_TYPES.has(errorType);
  return isCapacity ? capacityErrorInfo() : providerErrorInfo();
}

function sanitizeCloseReason(reason, apiKey) {
  if (!reason) return 'normal';
  let text = Buffer.isBuffer(reason) ? reason.toString('utf8') : String(reason);
  text = text.replace(
    /(?:[?&])?(?:api_key|access_token|token|key)=[^&\s]+/gi,
    '[redacted]'
  );
  const secret = typeof apiKey === 'string' ? apiKey : '';
  if (secret) text = text.split(secret).join('[redacted]');
  return text.slice(0, CLOSE_REASON_MAX_LENGTH);
}

function parseJsonFrame(raw) {
  let payload;
  try {
    const text =
      typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf8');
    payload = JSON.parse(text);
  } catch (_) {
    return null;
  }
  return payload && typeof payload === 'object' && !Array.isArray(payload)
    ? payload
    : null;
}

export class SonioxTranslationSession {
  constructor({
    fromLang,
    toLang,
    callbacks,
    env = process.env,
    sttUrl,
    ttsUrl,
    WebSocketImpl = WebSocket,
    startTimeoutMs,
    sttPingIntervalMs,
    ttsKeepaliveIntervalMs,
  } = {}) {
    this.fromLang = fromLang || {};
    this.toLang = toLang || {};
    this.callbacks = callbacks || {};
    this.env = env || {};
    this.WebSocketImpl = WebSocketImpl || WebSocket;

    // The generic relay `voice`/`model` arguments carry Gemini names, so
    // Soniox voice and models are configured only through SONIOX_* env vars.
    const envConfig = this.env;
    this.sttUrl = envText(
      sttUrl,
      envText(envConfig.SONIOX_STT_URL, DEFAULT_STT_URL)
    );
    this.ttsUrl = envText(
      ttsUrl,
      envText(envConfig.SONIOX_TTS_URL, DEFAULT_TTS_URL)
    );
    this.sttModel = envText(envConfig.SONIOX_STT_MODEL, DEFAULT_STT_MODEL);
    this.ttsModel = envText(envConfig.SONIOX_TTS_MODEL, DEFAULT_TTS_MODEL);
    this.voice = envText(envConfig.SONIOX_VOICE, DEFAULT_VOICE);
    this.endpointLatencyLevel = parseBoundedNumber(
      envConfig.SONIOX_ENDPOINT_LATENCY_LEVEL,
      { min: 0, max: 3, fallback: DEFAULT_ENDPOINT_LATENCY_LEVEL, integer: true }
    );
    this.endpointSensitivity = parseBoundedNumber(
      envConfig.SONIOX_ENDPOINT_SENSITIVITY,
      { min: -1, max: 1, fallback: DEFAULT_ENDPOINT_SENSITIVITY }
    );
    this.maxEndpointDelayMs = parseBoundedNumber(
      envConfig.SONIOX_MAX_ENDPOINT_DELAY_MS,
      {
        min: 500,
        max: 3000,
        fallback: DEFAULT_MAX_ENDPOINT_DELAY_MS,
        integer: true,
      }
    );
    this.startTimeoutMs = resolveStartTimeoutMs(startTimeoutMs);
    this.sttPingIntervalMs = resolvePositiveMs(
      sttPingIntervalMs,
      STT_PING_INTERVAL_MS
    );
    this.ttsKeepaliveIntervalMs = resolvePositiveMs(
      ttsKeepaliveIntervalMs,
      TTS_KEEPALIVE_INTERVAL_MS
    );

    this.sttWs = null;
    this.ttsWs = null;
    this.started = false;
    this.closed = false;
    this.ready = false;
    this.apiKey = '';
    this.sourceIso = '';
    this.targetIso = '';
    this.pingId = 0;
    this.startTimer = null;
    this.sttPingTimer = null;
    this.ttsKeepaliveTimer = null;
    this.ttsConnectTimer = null;
    this.ttsQueue = [];
    this.ttsStreamCounter = 0;
    this.streamSeed = crypto.randomBytes(4).toString('hex');
    this.activeStreamId = null;
    this.activeStreamHasText = false;
    this.knownStreamIds = new Set();
  }

  _invoke(name, ...args) {
    const fn = this.callbacks?.[name];
    if (typeof fn === 'function') fn(...args);
  }

  _isLiveStt(ws) {
    return this.sttWs === ws && !this.closed;
  }

  _isLiveTts(ws) {
    return this.ttsWs === ws && !this.closed;
  }

  _dropSocketListeners(ws) {
    try {
      ws.removeAllListeners?.();
    } catch (_) {}
    try {
      ws.on?.('error', () => {});
    } catch (_) {}
  }

  _disposeSocket(ws) {
    // Drop callbacks first so a closing socket cannot emit late events, then
    // keep an inert error listener so teardown never throws unhandled.
    this._dropSocketListeners(ws);
    try {
      ws.close();
    } catch (_) {}
  }

  _clearStartTimer() {
    if (this.startTimer) clearTimeout(this.startTimer);
    this.startTimer = null;
  }

  _clearTtsConnectTimer() {
    if (this.ttsConnectTimer) clearTimeout(this.ttsConnectTimer);
    this.ttsConnectTimer = null;
  }

  _clearTimers() {
    this._clearStartTimer();
    this._clearTtsConnectTimer();
    if (this.sttPingTimer) clearInterval(this.sttPingTimer);
    if (this.ttsKeepaliveTimer) clearInterval(this.ttsKeepaliveTimer);
    this.sttPingTimer = null;
    this.ttsKeepaliveTimer = null;
  }

  _releaseRuntime() {
    const stt = this.sttWs;
    const tts = this.ttsWs;
    this.sttWs = null;
    this.ttsWs = null;
    this.ttsQueue = [];
    this.activeStreamId = null;
    this.activeStreamHasText = false;
    this.knownStreamIds.clear();
    this._clearTimers();
    return { stt, tts };
  }

  _terminateWithError(errorInfo) {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    const { stt, tts } = this._releaseRuntime();
    if (stt) this._disposeSocket(stt);
    if (tts) this._disposeSocket(tts);
    this._invoke('onError', errorInfo);
  }

  _failProvider() {
    this._terminateWithError(providerErrorInfo());
  }

  _rejectStart(code, message) {
    this.closed = true;
    this._invoke('onError', { code, message });
  }

  _markReady() {
    if (this.ready || this.closed) return;
    this.ready = true;
    this._clearStartTimer();
    this._invoke('onReady');
  }

  _handleSttMessage(raw) {
    const payload = parseJsonFrame(raw);
    if (!payload) return;
    if (hasUpstreamError(payload)) {
      this._terminateWithError(mapUpstreamError(payload));
      return;
    }
    if (payload.type === 'pong') {
      this._markReady();
      if (this.closed) return;
    }
    if (!Array.isArray(payload.tokens)) return;

    // The first non-error token response also proves the stream is live.
    this._markReady();
    if (this.closed) return;
    for (const token of payload.tokens) {
      if (this.closed) return;
      if (token && typeof token === 'object' && token.is_final === true) {
        this._handleFinalToken(token);
      }
    }
  }

  _handleFinalToken(token) {
    const text = typeof token.text === 'string' ? token.text : '';
    if (text.trim() === '<end>') {
      this._finishUtterance();
      return;
    }
    if (!text) return;

    const status = token.translation_status;
    if (status === 'original') {
      this._invoke('onSourceTranscript', text);
      return;
    }
    if (status !== 'translation') return;
    if (!tokenMatchesTargetLanguage(token.language, this.targetIso)) return;
    this._invoke('onTranscript', text);
    if (this.closed) return;
    this._sendTtsText(text);
  }

  _ensureTtsSocket() {
    if (this.closed || this.ttsWs) return;
    let ws;
    try {
      ws = new this.WebSocketImpl(this.ttsUrl, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
      });
    } catch (_) {
      this._failProvider();
      return;
    }
    this.ttsWs = ws;
    // Bound the lazy TTS connect/handshake so a stalled TCP/TLS peer fails
    // safely instead of leaving the session ready with an unbounded queue.
    this.ttsConnectTimer = setTimeout(() => {
      this.ttsConnectTimer = null;
      if (!this._isLiveTts(ws) || ws.readyState === 1) return;
      this._failProvider();
    }, this.startTimeoutMs);
    this.ttsConnectTimer.unref?.();

    ws.on('open', () => {
      if (!this._isLiveTts(ws)) return;
      this._clearTtsConnectTimer();
      const queued = this.ttsQueue;
      this.ttsQueue = [];
      for (const message of queued) {
        if (!this._isLiveTts(ws)) return;
        try {
          ws.send(JSON.stringify(message));
        } catch (_) {
          this._failProvider();
          return;
        }
      }
      this.ttsKeepaliveTimer = setInterval(() => {
        const socket = this.ttsWs;
        if (this.closed || socket !== ws || socket.readyState !== 1) return;
        try {
          socket.send(JSON.stringify({ keep_alive: true }));
        } catch (_) {}
      }, this.ttsKeepaliveIntervalMs);
      this.ttsKeepaliveTimer.unref?.();
    });
    ws.on('message', (raw) => {
      if (this._isLiveTts(ws)) this._handleTtsMessage(raw);
    });
    ws.on('error', () => {
      if (!this._isLiveTts(ws)) return;
      this._clearTtsConnectTimer();
      this._failProvider();
    });
    ws.on('close', () => {
      if (!this._isLiveTts(ws)) return;
      this._clearTtsConnectTimer();
      this._failProvider();
    });
  }

  _sendTtsMessage(message) {
    if (this.closed) return;
    const ws = this.ttsWs;
    if (!ws) return;
    if (ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(message));
      } catch (_) {
        this._failProvider();
      }
      return;
    }
    if (ws.readyState === 0) this.ttsQueue.push(message);
  }

  _sendTtsText(text) {
    if (this.closed) return;
    this._ensureTtsSocket();
    if (this.closed || !this.ttsWs) return;

    if (!this.activeStreamId) {
      this.ttsStreamCounter += 1;
      const streamId = `sx-${this.streamSeed}-${this.ttsStreamCounter}`;
      this.activeStreamId = streamId;
      this.activeStreamHasText = false;
      this.knownStreamIds.add(streamId);
      this._sendTtsMessage(
        buildTtsConfig({
          streamId,
          language: this.targetIso,
          model: this.ttsModel,
          voice: this.voice,
        })
      );
      if (this.closed || !this.activeStreamId) return;
    }
    this._sendTtsMessage({
      text,
      text_end: false,
      stream_id: this.activeStreamId,
    });
    this.activeStreamHasText = true;
  }

  _finishUtterance() {
    if (this.closed) return;
    const streamId = this.activeStreamId;
    if (!streamId) return;
    const hadText = this.activeStreamHasText;
    this.activeStreamId = null;
    this.activeStreamHasText = false;
    if (hadText) {
      this._sendTtsMessage({ text: '', text_end: true, stream_id: streamId });
    }
  }

  _handleTtsMessage(raw) {
    const payload = parseJsonFrame(raw);
    if (!payload) return;
    if (hasUpstreamError(payload)) {
      this._terminateWithError(mapUpstreamError(payload));
      return;
    }

    const streamId = payload.stream_id;
    const hasStreamId =
      typeof streamId === 'string' ? streamId !== '' : streamId != null;
    if (typeof payload.audio === 'string' && payload.audio.length > 0) {
      // Only known streams are forwarded (including tail audio after
      // `audio_end` until `terminated:true`). Missing/unknown/terminated
      // stream frames are ignored.
      if (hasStreamId && this.knownStreamIds.has(streamId)) {
        let audio = null;
        try {
          audio = Buffer.from(payload.audio, 'base64');
        } catch (_) {}
        if (audio && audio.length > 0) {
          this._invoke('onAudio', audio);
          if (this.closed) return;
        }
      }
    }
    if (payload.terminated === true && hasStreamId) {
      if (!this.knownStreamIds.has(streamId)) return;
      this.knownStreamIds.delete(streamId);
      if (this.activeStreamId === streamId) {
        this.activeStreamId = null;
        this.activeStreamHasText = false;
      }
    }
  }

  _handleSttClose(ws, code, reason) {
    if (!this._isLiveStt(ws)) return;
    this.closed = true;
    this.ready = false;
    const { stt, tts } = this._releaseRuntime();
    if (stt) this._dropSocketListeners(stt);
    if (tts) this._disposeSocket(tts);
    this._invoke('onClosed', {
      code: Number(code) || null,
      reason: sanitizeCloseReason(reason, this.apiKey),
    });
  }

  async start() {
    if (this.started || this.closed) return;
    this.started = true;

    const fromCode = this.fromLang?.code;
    const toCode = this.toLang?.code;
    if (isSameLanguageFamily(fromCode, toCode)) {
      this._rejectStart(
        'SONIOX_SAME_LANGUAGE_DIRECT',
        SAME_LANGUAGE_DIRECT_MESSAGE
      );
      return;
    }

    const apiKey = String(this.env?.SONIOX_API_KEY || '').trim();
    if (!apiKey) {
      this._rejectStart(
        'SONIOX_NOT_CONFIGURED',
        'Soniox is not configured on the relay server.'
      );
      return;
    }

    const sourceIso = sonioxLanguage(fromCode);
    const targetIso = sonioxLanguage(toCode);
    if (!sourceIso || !targetIso) {
      this._rejectStart(
        'SONIOX_LANG_UNSUPPORTED',
        'Soniox cannot translate this language pair.'
      );
      return;
    }
    this.apiKey = apiKey;
    this.sourceIso = sourceIso;
    this.targetIso = targetIso;

    let ws;
    try {
      ws = new this.WebSocketImpl(this.sttUrl, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    } catch (_) {
      this._failProvider();
      return;
    }
    this.sttWs = ws;

    ws.on('open', () => {
      if (!this._isLiveStt(ws)) return;
      const config = buildSttConfig({
        sourceLanguage: this.sourceIso,
        targetLanguage: this.targetIso,
        model: this.sttModel,
        endpointLatencyLevel: this.endpointLatencyLevel,
        endpointSensitivity: this.endpointSensitivity,
        maxEndpointDelayMs: this.maxEndpointDelayMs,
      });
      this.pingId = 1;
      try {
        ws.send(JSON.stringify(config));
        ws.send(JSON.stringify({ type: 'ping', id: this.pingId }));
      } catch (_) {
        this._failProvider();
        return;
      }
      this.sttPingTimer = setInterval(() => {
        const socket = this.sttWs;
        if (this.closed || socket !== ws || socket.readyState !== 1) return;
        this.pingId += 1;
        try {
          socket.send(JSON.stringify({ type: 'ping', id: this.pingId }));
        } catch (_) {}
      }, this.sttPingIntervalMs);
      this.sttPingTimer.unref?.();
    });
    ws.on('message', (raw) => {
      if (this._isLiveStt(ws)) this._handleSttMessage(raw);
    });
    ws.on('error', () => {
      // Never surface raw socket errors: they can contain the upstream URL/key.
      if (this._isLiveStt(ws)) this._failProvider();
    });
    ws.on('close', (code, reason) => {
      this._handleSttClose(ws, code, reason);
    });

    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      if (this.closed || this.ready) return;
      this._terminateWithError({
        code: 'SONIOX_START_TIMEOUT',
        message: START_TIMEOUT_MESSAGE,
      });
    }, this.startTimeoutMs);
    this.startTimer.unref?.();
  }

  sendAudio(buffer) {
    if (!this.ready || this.closed || buffer == null) return;
    const ws = this.sttWs;
    if (!ws || ws.readyState !== 1) return;
    let chunk;
    try {
      chunk = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    } catch (_) {
      return;
    }
    if (chunk.length === 0) return;
    try {
      ws.send(chunk);
    } catch (_) {}
  }

  stop() {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    const activeStreamId = this.activeStreamId;
    const { stt, tts } = this._releaseRuntime();
    if (stt) {
      try {
        if (stt.readyState === 1) stt.send('');
      } catch (_) {}
      this._disposeSocket(stt);
    }
    if (tts) {
      try {
        if (tts.readyState === 1 && activeStreamId) {
          tts.send(JSON.stringify({ stream_id: activeStreamId, cancel: true }));
        }
      } catch (_) {}
      this._disposeSocket(tts);
    }
  }
}

function runProbe({ env = process.env } = {}) {
  return Promise.resolve({
    state: isSonioxConfigured(env) ? 'configured' : 'no_key',
    at: new Date().toISOString(),
  });
}

export const sonioxProvider = {
  id: 'soniox',
  displayName: 'Soniox',
  requiredEnv: ['SONIOX_API_KEY'],
  isConfigured(env = process.env) {
    return isSonioxConfigured(env);
  },
  sourceCode(code) {
    return sonioxLanguage(code);
  },
  targetCode(code) {
    return sonioxLanguage(code);
  },
  supportsCode(code) {
    const key = typeof code === 'string' ? code.trim() : '';
    return SONIOX_SUPPORTED_CODE_SET.has(key);
  },
  supportedCodes() {
    return [...SONIOX_SUPPORTED_CODES];
  },
  notes() {
    return (
      'Bangla is supported as both source and target; ' +
      `${SONIOX_SUPPORTED_CODES.length} of ${APP_LANGUAGE_CODES.length} ` +
      'app languages translatable. Chinese Traditional (zh-TW) is not ' +
      'supported yet; Punjabi and 16 other app languages stay on direct ' +
      'voice. Two-stage STT+translation to TTS pipeline adds extra latency.'
    );
  },
  limits: {},
  probe(options = {}) {
    return runProbe(options);
  },
  createSession(options = {}) {
    return new SonioxTranslationSession(options);
  },
};
