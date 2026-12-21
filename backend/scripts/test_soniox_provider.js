/**
 * Guards the Soniox provider adapter against local mock STT and TTS
 * WebSocket servers.
 *
 * Runs entirely on 127.0.0.1 with ephemeral ports, so no Soniox key or
 * network access is required.
 *
 * Run: node scripts/test_soniox_provider.js
 */
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import net from 'node:net';

import { WebSocketServer } from 'ws';

import { APP_LANGUAGE_CODES } from '../services/translation/app_languages.js';
import { sonioxProvider } from '../services/translation/providers/soniox.js';

const CAPACITY_MESSAGE =
  'Translation capacity is full. The call continues with direct voice.';
const PROVIDER_MESSAGE =
  'Translation provider error occurred. Please try again.';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, label, timeoutMs = 2000) {
  const startedAt = Date.now();
  for (;;) {
    const value = predicate();
    if (value) return value;
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Timed out waiting for ${label}`);
    }
    await delay(10);
  }
}

function createCallbacks() {
  const calls = {
    ready: 0,
    audio: [],
    transcripts: [],
    sourceTranscripts: [],
    partials: [],
    errors: [],
    closed: [],
  };
  const callbacks = {
    onReady() {
      calls.ready += 1;
    },
    onAudio(buffer) {
      calls.audio.push(buffer);
    },
    onTranscript(text) {
      calls.transcripts.push(text);
    },
    onSourceTranscript(text) {
      calls.sourceTranscripts.push(text);
    },
    onPartial(text) {
      calls.partials.push(text);
    },
    onError(error) {
      calls.errors.push(error);
    },
    onClosed(info) {
      calls.closed.push(info);
    },
  };
  return { calls, callbacks };
}

async function startMockServer() {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const connections = [];

  wss.on('connection', (socket, request) => {
    const connection = {
      socket,
      request,
      messages: [],
      frames: [],
      rawText: [],
      events: [],
      closed: false,
      closeCode: null,
      closeReason: '',
    };
    socket.on('message', (raw, isBinary) => {
      const data = Buffer.from(raw);
      connection.frames.push({ isBinary: Boolean(isBinary), data });
      if (isBinary) {
        connection.events.push({ kind: 'binary', data });
        return;
      }
      const text = data.toString('utf8');
      connection.rawText.push(text);
      if (text.length === 0) {
        connection.events.push({ kind: 'empty' });
        return;
      }
      let message;
      try {
        message = JSON.parse(text);
      } catch (_) {
        connection.events.push({ kind: 'invalid_json', text });
        return;
      }
      connection.messages.push(message);
      connection.events.push({ kind: 'message', message });
    });
    socket.on('error', () => {});
    socket.on('close', (code, reason) => {
      connection.closed = true;
      connection.closeCode = code;
      connection.closeReason = reason.toString('utf8');
      connection.events.push({
        kind: 'close',
        code,
        reason: connection.closeReason,
      });
    });
    connections.push(connection);
  });

  await once(wss, 'listening');
  const { port } = wss.address();

  return {
    port,
    url: `ws://127.0.0.1:${port}`,
    connections,
    waitForConnection(index = 0, timeoutMs = 2000) {
      if (connections.length > index) return Promise.resolve(connections[index]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          wss.off('connection', onConnection);
          reject(new Error(`Timed out waiting for WS connection ${index}`));
        }, timeoutMs);
        function onConnection() {
          if (connections.length > index) {
            clearTimeout(timer);
            wss.off('connection', onConnection);
            resolve(connections[index]);
          }
        }
        wss.on('connection', onConnection);
      });
    },
    async close() {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch (_) {}
      }
      await new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}

async function withMockServers(run) {
  const stt = await startMockServer();
  const tts = await startMockServer();
  try {
    return await run({ stt, tts });
  } finally {
    await stt.close();
    await tts.close();
  }
}

async function startStalledTcpServer() {
  const sockets = [];
  const received = [];
  const server = net.createServer((socket) => {
    const entry = { socket, closed: false, chunks: [] };
    sockets.push(entry);
    socket.on('data', (chunk) => {
      const data = Buffer.from(chunk);
      entry.chunks.push(data);
      received.push(data);
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      entry.closed = true;
    });
  });
  await new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', onError);
      resolve();
    });
  });
  server.on('error', () => {});
  const { port } = server.address();
  return {
    url: `ws://127.0.0.1:${port}`,
    sockets,
    receivedBytes: () => received.reduce((sum, chunk) => sum + chunk.length, 0),
    async close() {
      for (const entry of sockets) {
        try {
          entry.socket.destroy();
        } catch (_) {}
      }
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

const binaryFrames = (connection) =>
  connection.frames.filter((frame) => frame.isBinary);

function sendJson(connection, payload) {
  connection.socket.send(JSON.stringify(payload));
}

function assertNoSecretsInConnection(connection, key) {
  assert.equal(
    connection.request.url.includes('?'),
    false,
    'WS URL must not have a query string'
  );
  assert.equal(
    /api_key|key=|token=/i.test(connection.request.url),
    false,
    'WS URL must not use key/token query params'
  );
  if (key.length >= 4) {
    assert.equal(
      connection.request.url.includes(key),
      false,
      'WS URL must not contain the API key'
    );
  }
  for (const text of connection.rawText) {
    if (key.length >= 4) {
      assert.equal(
        text.includes(key),
        false,
        'outgoing frame must not contain the API key'
      );
    }
    assert.equal(
      text.includes('api_key'),
      false,
      'outgoing frame must not contain an api_key field'
    );
  }
}

async function openTranslatedSession({ stt, tts }) {
  const sttIndex = stt.connections.length;
  const ttsIndex = tts.connections.length;
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi', englishName: 'Hindi' },
    toLang: { code: 'en-GB', englishName: 'English (UK)' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
  });
  await session.start();
  const sttConn = await stt.waitForConnection(sttIndex);
  await waitFor(() => sttConn.messages.length >= 2, 'STT config and ping');
  sendJson(sttConn, { type: 'pong', id: 1 });
  await waitFor(() => calls.ready === 1, 'onReady');
  sendJson(sttConn, {
    tokens: [
      {
        text: 'Hello',
        is_final: true,
        translation_status: 'translation',
        language: 'en',
      },
    ],
  });
  await waitFor(() => calls.transcripts.length === 1, 'onTranscript');
  const ttsConn = await tts.waitForConnection(ttsIndex);
  await waitFor(() => ttsConn.messages.length >= 2, 'TTS config and text');
  return { session, calls, callbacks, sttConn, ttsConn };
}

class FakeWebSocket extends EventEmitter {
  static instances = [];

  constructor(url, options) {
    super();
    this.url = url;
    this.options = options;
    this.readyState = 0;
    this.sent = [];
    FakeWebSocket.instances.push(this);
  }

  send(data) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
  }

  open() {
    this.readyState = 1;
    this.emit('open');
  }
}

// --- Descriptor ---
{
  assert.equal(sonioxProvider.id, 'soniox');
  assert.equal(sonioxProvider.displayName, 'Soniox');
  assert.deepEqual(sonioxProvider.requiredEnv, ['SONIOX_API_KEY']);
  assert.deepEqual(sonioxProvider.limits, {});

  assert.equal(sonioxProvider.isConfigured({ SONIOX_API_KEY: 'k' }), true);
  assert.equal(sonioxProvider.isConfigured({ SONIOX_API_KEY: '  k  ' }), true);
  assert.equal(sonioxProvider.isConfigured({ SONIOX_API_KEY: '   ' }), false);
  assert.equal(sonioxProvider.isConfigured({}), false);

  const supported = sonioxProvider.supportedCodes();
  assert.equal(supported.length, 58);
  assert.equal(new Set(supported).size, 58);
  for (const code of supported) {
    assert.ok(APP_LANGUAGE_CODES.includes(code), `${code} is an app code`);
  }
  for (const code of [
    'bn',
    'bn-IN',
    'en',
    'en-GB',
    'hi',
    'zh',
    'gu',
    'ta',
    'te',
    'kn',
    'ml',
    'mr',
  ]) {
    assert.equal(sonioxProvider.supportsCode(code), true, `${code} supported`);
  }
  for (const code of ['zh-TW', 'pa', 'ne', 'si', 'as', 'or', 'my', 'sd', '']) {
    assert.equal(
      sonioxProvider.supportsCode(code),
      false,
      `${code} unsupported`
    );
  }
  assert.equal(sonioxProvider.supportsCode('  bn  '), true);
  assert.equal(sonioxProvider.supportsCode('BN'), false);
  assert.equal(sonioxProvider.supportsCode(null), false);
  assert.equal(sonioxProvider.supportsCode(undefined), false);

  const copy = sonioxProvider.supportedCodes();
  copy.push('zz');
  assert.equal(sonioxProvider.supportedCodes().length, 58);
  assert.equal(sonioxProvider.supportsCode('zz'), false);

  assert.equal(sonioxProvider.sourceCode('bn'), 'bn');
  assert.equal(sonioxProvider.sourceCode('bn-IN'), 'bn');
  assert.equal(sonioxProvider.sourceCode('en-GB'), 'en');
  assert.equal(sonioxProvider.sourceCode('zh'), 'zh');
  assert.equal(sonioxProvider.targetCode('bn-IN'), 'bn');
  assert.equal(sonioxProvider.targetCode('en-GB'), 'en');
  assert.equal(sonioxProvider.targetCode('zh-TW'), '');
  assert.equal(sonioxProvider.sourceCode('pa'), '');
  assert.equal(sonioxProvider.targetCode('ne'), '');

  const notes = sonioxProvider.notes();
  assert.match(notes, /Bangla/i);
  assert.match(notes, /source/i);
  assert.match(notes, /target/i);
  assert.match(notes, /58 of 76/);
  assert.match(notes, /Chinese Traditional/i);
  assert.match(notes, /zh-TW/);
  assert.match(notes, /two-stage/i);
  assert.match(notes, /STT/i);
  assert.match(notes, /TTS/i);
  assert.match(notes, /latency/i);
}

// --- Probe (no network handshake, no sockets) ---
{
  const noKey = await sonioxProvider.probe({ env: {} });
  assert.equal(noKey.state, 'no_key');
  assert.equal(typeof noKey.at, 'string');
  assert.equal(Number.isNaN(Date.parse(noKey.at)), false);

  const configured = await sonioxProvider.probe({
    env: { SONIOX_API_KEY: 'k' },
  });
  assert.equal(configured.state, 'configured');
  assert.equal(Number.isNaN(Date.parse(configured.at)), false);

  let probeCtorCalls = 0;
  class ProbeWebSocket {
    constructor() {
      probeCtorCalls += 1;
      throw new Error('probe must not open a WebSocket');
    }
  }
  const guarded = await sonioxProvider.probe({
    env: { SONIOX_API_KEY: 'k' },
    WebSocketImpl: ProbeWebSocket,
    sttUrl: 'ws://127.0.0.1:1',
    ttsUrl: 'ws://127.0.0.1:1',
  });
  assert.equal(guarded.state, 'configured');
  assert.equal(probeCtorCalls, 0);

  await withMockServers(async ({ stt, tts }) => {
    const p1 = await sonioxProvider.probe({
      env: { SONIOX_API_KEY: 'k' },
      sttUrl: stt.url,
      ttsUrl: tts.url,
    });
    const p2 = await sonioxProvider.probe({
      env: {},
      sttUrl: stt.url,
      ttsUrl: tts.url,
    });
    assert.equal(p1.state, 'configured');
    assert.equal(p2.state, 'no_key');
    await delay(40);
    assert.equal(stt.connections.length, 0);
    assert.equal(tts.connections.length, 0);
  });
}

// --- Entry guards reject before opening any socket ---
await withMockServers(async ({ stt, tts }) => {
  const cases = [
    {
      fromLang: { code: 'bn' },
      toLang: { code: 'bn-IN' },
      env: { SONIOX_API_KEY: 'test-key' },
      code: 'SONIOX_SAME_LANGUAGE_DIRECT',
      message: 'Same-language calls use direct voice.',
    },
    {
      // Same-language guard takes precedence even with no API key configured.
      fromLang: { code: 'en' },
      toLang: { code: 'en-GB' },
      env: {},
      code: 'SONIOX_SAME_LANGUAGE_DIRECT',
      message: 'Same-language calls use direct voice.',
    },
    {
      fromLang: { code: 'hi' },
      toLang: { code: 'en-GB' },
      env: {},
      code: 'SONIOX_NOT_CONFIGURED',
      message: 'Soniox is not configured on the relay server.',
    },
    {
      fromLang: { code: 'ne' },
      toLang: { code: 'hi' },
      env: { SONIOX_API_KEY: 'test-key' },
      code: 'SONIOX_LANG_UNSUPPORTED',
      message: 'Soniox cannot translate this language pair.',
    },
    {
      fromLang: { code: 'hi' },
      toLang: { code: 'zh-TW' },
      env: { SONIOX_API_KEY: 'test-key' },
      code: 'SONIOX_LANG_UNSUPPORTED',
      message: 'Soniox cannot translate this language pair.',
    },
    {
      // Empty/missing language codes are rejected as unsupported pairs.
      fromLang: {},
      toLang: { code: 'en' },
      env: { SONIOX_API_KEY: 'test-key' },
      code: 'SONIOX_LANG_UNSUPPORTED',
      message: 'Soniox cannot translate this language pair.',
    },
    {
      fromLang: { code: 'hi' },
      toLang: {},
      env: { SONIOX_API_KEY: 'test-key' },
      code: 'SONIOX_LANG_UNSUPPORTED',
      message: 'Soniox cannot translate this language pair.',
    },
  ];

  for (const testCase of cases) {
    const { calls, callbacks } = createCallbacks();
    const session = sonioxProvider.createSession({
      fromLang: testCase.fromLang,
      toLang: testCase.toLang,
      callbacks,
      env: testCase.env,
      sttUrl: stt.url,
      ttsUrl: tts.url,
    });
    try {
      await session.start();
      await session.start();
      await delay(50);
      assert.equal(calls.errors.length, 1, `${testCase.code} onError once`);
      assert.equal(calls.errors[0].code, testCase.code);
      assert.equal(calls.errors[0].message, testCase.message);
      assert.equal(calls.ready, 0);
      assert.equal(calls.transcripts.length, 0);
      assert.equal(calls.audio.length, 0);
      assert.equal(calls.closed.length, 0);
      assert.equal(JSON.stringify(calls.errors).includes('test-key'), false);
    } finally {
      session.stop();
      session.stop();
    }
  }
  await delay(40);
  assert.equal(stt.connections.length, 0);
  assert.equal(tts.connections.length, 0);
});

// --- Happy path: STT handshake, audio, tokens, TTS streams, stop ---
await withMockServers(async ({ stt, tts }) => {
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi', englishName: 'Hindi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
  });

  try {
    await session.start();
    const sttConn = await stt.waitForConnection(0);
    assert.equal(stt.connections.length, 1);
    assert.equal(sttConn.request.headers.authorization, 'Bearer test-key');
    assert.equal(sttConn.request.url.includes('?'), false);
    assert.equal(sttConn.request.url.includes('test-key'), false);
    assert.equal(sttConn.request.url.toLowerCase().includes('api_key'), false);

    const config = await waitFor(() => sttConn.messages[0], 'STT config');
    assert.deepEqual(config, {
      model: 'stt-rt-v6',
      audio_format: 'pcm_s16le',
      sample_rate: 16000,
      num_channels: 1,
      language_hints: ['hi'],
      translation: { type: 'one_way', target_language: 'en' },
      enable_endpoint_detection: true,
      endpoint_latency_adjustment_level: 2,
      endpoint_sensitivity: 0.3,
      max_endpoint_delay_ms: 1500,
    });
    assert.equal('api_key' in config, false);
    const ping = await waitFor(() => sttConn.messages[1], 'STT ping');
    assert.deepEqual(ping, { type: 'ping', id: 1 });

    // Audio before pong/ready is dropped, not queued.
    session.sendAudio(Buffer.alloc(3200, 5));
    await delay(60);
    assert.equal(binaryFrames(sttConn).length, 0);
    assert.equal(calls.ready, 0);

    // Pong marks ready exactly once.
    sendJson(sttConn, { type: 'pong', id: 1 });
    await waitFor(() => calls.ready === 1, 'onReady');
    assert.equal(calls.ready, 1);
    sendJson(sttConn, { type: 'pong', id: 1 });
    await delay(30);
    assert.equal(calls.ready, 1);

    // Audio after ready is a single binary frame, not base64 JSON.
    const audioIn = Buffer.from([10, 20, 30, 40]);
    session.sendAudio(audioIn);
    await waitFor(() => binaryFrames(sttConn).length === 1, 'binary audio frame');
    assert.deepEqual(binaryFrames(sttConn)[0].data, audioIn);
    assert.equal(
      sttConn.messages.some((m) => JSON.stringify(m).includes('ChQeKA==')),
      false
    );

    // Mixed tokens: non-finals ignored, final original -> source transcript,
    // final translation -> transcript + eager TTS text.
    sendJson(sttConn, {
      tokens: [
        { text: 'न', is_final: false, translation_status: 'original', language: 'hi' },
        { text: 'He', is_final: false, translation_status: 'translation', language: 'en' },
        { text: 'नमस्ते', is_final: true, translation_status: 'original', language: 'hi' },
        { text: 'Hello', is_final: true, translation_status: 'translation', language: 'en' },
      ],
    });
    await waitFor(
      () => calls.transcripts.length === 1 && calls.sourceTranscripts.length === 1,
      'final transcripts'
    );
    assert.deepEqual(calls.sourceTranscripts, ['नमस्ते']);
    assert.deepEqual(calls.transcripts, ['Hello']);
    assert.equal(calls.partials.length, 0);

    const ttsConn = await tts.waitForConnection(0);
    assert.equal(tts.connections.length, 1);
    assert.equal(ttsConn.request.headers.authorization, 'Bearer test-key');
    const ttsConfig = await waitFor(() => ttsConn.messages[0], 'TTS config');
    assert.equal(ttsConfig.model, 'tts-rt-v2');
    assert.equal(ttsConfig.language, 'en');
    assert.equal(ttsConfig.voice, 'Adrian');
    assert.equal(ttsConfig.audio_format, 'pcm_s16le');
    assert.equal(ttsConfig.sample_rate, 24000);
    assert.equal(typeof ttsConfig.stream_id, 'string');
    assert.ok(ttsConfig.stream_id.length > 0);
    assert.equal('api_key' in ttsConfig, false);
    const firstStreamId = ttsConfig.stream_id;

    const firstText = await waitFor(() => ttsConn.messages[1], 'TTS text');
    assert.deepEqual(firstText, {
      text: 'Hello',
      text_end: false,
      stream_id: firstStreamId,
    });

    // Next translated token is a second text chunk on the same stream.
    sendJson(sttConn, {
      tokens: [
        { text: ' there', is_final: true, translation_status: 'translation', language: 'en' },
      ],
    });
    await waitFor(() => calls.transcripts.length === 2, 'second transcript');
    assert.deepEqual(calls.transcripts, ['Hello', ' there']);
    const secondText = await waitFor(() => ttsConn.messages[2], 'second TTS text');
    assert.deepEqual(secondText, {
      text: ' there',
      text_end: false,
      stream_id: firstStreamId,
    });

    // Wrong-language translation and status 'none' final tokens are ignored.
    sendJson(sttConn, {
      tokens: [
        { text: 'Bonjour', is_final: true, translation_status: 'translation', language: 'fr' },
        { text: 'noise', is_final: true, translation_status: 'none', language: 'hi' },
      ],
    });
    await delay(50);
    assert.deepEqual(calls.transcripts, ['Hello', ' there']);
    assert.equal(ttsConn.messages.length, 3);

    // TTS audio is decoded and forwarded as a Buffer.
    sendJson(ttsConn, {
      stream_id: firstStreamId,
      audio: Buffer.from([1, 2, 3]).toString('base64'),
      audio_end: false,
    });
    await waitFor(() => calls.audio.length === 1, 'onAudio');
    assert.ok(Buffer.isBuffer(calls.audio[0]));
    assert.deepEqual(calls.audio[0], Buffer.from([1, 2, 3]));

    // <end> final token finishes the active TTS stream with an empty
    // text_end frame and emits no transcripts.
    sendJson(sttConn, {
      tokens: [{ text: '<end>', is_final: true, translation_status: 'none' }],
    });
    const endFrame = await waitFor(
      () => ttsConn.messages.find((m) => m.text_end === true),
      'TTS text_end frame'
    );
    assert.deepEqual(endFrame, {
      text: '',
      text_end: true,
      stream_id: firstStreamId,
    });
    assert.deepEqual(calls.transcripts, ['Hello', ' there']);
    assert.deepEqual(calls.sourceTranscripts, ['नमस्ते']);

    // Tail audio after text_end is still forwarded until terminated:true,
    // including frames carrying audio_end:true.
    sendJson(ttsConn, {
      stream_id: firstStreamId,
      audio: Buffer.from([4, 5]).toString('base64'),
      audio_end: true,
    });
    await waitFor(() => calls.audio.length === 2, 'tail onAudio');
    assert.deepEqual(calls.audio[1], Buffer.from([4, 5]));

    // Audio frames without a stream_id are ignored even while the stream is
    // known and active.
    sendJson(ttsConn, { audio: Buffer.from([6]).toString('base64') });
    await delay(30);
    assert.equal(calls.audio.length, 2);

    sendJson(ttsConn, { stream_id: firstStreamId, terminated: true });
    await delay(30);
    assert.equal(ttsConn.messages.length, 4);

    // Duplicate terminated frames and audio for missing/unknown/terminated
    // streams are ignored.
    sendJson(ttsConn, { stream_id: firstStreamId, terminated: true });
    sendJson(ttsConn, { audio: Buffer.from([7]).toString('base64') });
    sendJson(ttsConn, {
      stream_id: firstStreamId,
      audio: Buffer.from([9]).toString('base64'),
    });
    sendJson(ttsConn, {
      stream_id: 'sx-unknown-999',
      audio: Buffer.from([8]).toString('base64'),
    });
    await delay(40);
    assert.equal(calls.audio.length, 2);
    assert.equal(calls.errors.length, 0);

    // Next utterance opens a fresh stream_id with its own config first.
    const beforeCount = ttsConn.messages.length;
    sendJson(sttConn, {
      tokens: [
        { text: 'Again', is_final: true, translation_status: 'translation', language: 'en' },
      ],
    });
    await waitFor(() => calls.transcripts.length === 3, 'third transcript');
    const newConfig = await waitFor(
      () => {
        const slice = ttsConn.messages.slice(beforeCount);
        return slice.find(
          (m) => typeof m.stream_id === 'string' && m.language === 'en' && 'model' in m
        );
      },
      'new TTS config'
    );
    assert.notEqual(newConfig.stream_id, firstStreamId);
    assert.equal(newConfig.model, 'tts-rt-v2');
    assert.equal(newConfig.voice, 'Adrian');
    assert.equal(newConfig.audio_format, 'pcm_s16le');
    assert.equal(newConfig.sample_rate, 24000);
    const newConfigIndex = ttsConn.messages.indexOf(newConfig);
    assert.deepEqual(ttsConn.messages[newConfigIndex + 1], {
      text: 'Again',
      text_end: false,
      stream_id: newConfig.stream_id,
    });

    assertNoSecretsInConnection(sttConn, 'test-key');
    assertNoSecretsInConnection(ttsConn, 'test-key');
    assert.equal(calls.partials.length, 0);
    assert.equal(calls.errors.length, 0);
    assert.equal(calls.closed.length, 0);

    // Stop: idempotent, sockets close, late messages/audio are ignored.
    const snapshot = {
      ready: calls.ready,
      audio: calls.audio.length,
      transcripts: calls.transcripts.length,
      sourceTranscripts: calls.sourceTranscripts.length,
      partials: calls.partials.length,
      errors: calls.errors.length,
      closed: calls.closed.length,
      sttBinary: binaryFrames(sttConn).length,
    };
    session.stop();
    session.stop();
    try {
      if (sttConn.socket.readyState === 1) {
        sendJson(sttConn, {
          tokens: [
            { text: 'late', is_final: true, translation_status: 'translation', language: 'en' },
          ],
        });
      }
      if (ttsConn.socket.readyState === 1) {
        sendJson(ttsConn, {
          stream_id: newConfig.stream_id,
          audio: Buffer.from([7]).toString('base64'),
        });
      }
    } catch (_) {}
    session.sendAudio(Buffer.from([1, 2, 3]));
    await waitFor(() => sttConn.closed && ttsConn.closed, 'sockets closed');
    await delay(50);
    assert.equal(calls.ready, snapshot.ready);
    assert.equal(calls.audio.length, snapshot.audio);
    assert.equal(calls.transcripts.length, snapshot.transcripts);
    assert.equal(calls.sourceTranscripts.length, snapshot.sourceTranscripts);
    assert.equal(calls.partials.length, snapshot.partials);
    assert.equal(calls.errors.length, snapshot.errors);
    assert.equal(calls.closed.length, snapshot.closed);
    assert.equal(binaryFrames(sttConn).length, snapshot.sttBinary);
    assert.equal(sttConn.closed, true);
    assert.equal(ttsConn.closed, true);
  } finally {
    session.stop();
  }
});

// --- Translated token language normalization (base/alias tolerant) ---
async function assertTranslatedTokenLanguage({
  stt,
  tts,
  fromCode,
  toCode,
  ignoredLanguage,
  acceptedLanguage,
  text,
}) {
  const sttIndex = stt.connections.length;
  const ttsIndex = tts.connections.length;
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: fromCode },
    toLang: { code: toCode },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
  });
  try {
    await session.start();
    const sttConn = await stt.waitForConnection(sttIndex);
    await waitFor(() => sttConn.messages.length >= 2, 'STT config and ping');
    sendJson(sttConn, { type: 'pong', id: 1 });
    await waitFor(() => calls.ready === 1, 'onReady');

    if (ignoredLanguage) {
      sendJson(sttConn, {
        tokens: [
          {
            text: 'ignored',
            is_final: true,
            translation_status: 'translation',
            language: ignoredLanguage,
          },
        ],
      });
      await delay(40);
      assert.deepEqual(calls.transcripts, []);
      assert.equal(tts.connections.length, ttsIndex);
    }

    const token = {
      text,
      is_final: true,
      translation_status: 'translation',
    };
    if (acceptedLanguage !== undefined) token.language = acceptedLanguage;
    sendJson(sttConn, { tokens: [token] });
    await waitFor(() => calls.transcripts.length === 1, 'onTranscript');
    assert.deepEqual(calls.transcripts, [text]);
    const ttsConn = await tts.waitForConnection(ttsIndex);
    await waitFor(() => ttsConn.messages.length >= 2, 'TTS config and text');
    assert.equal(ttsConn.messages[0].language, sonioxProvider.targetCode(toCode));
    assert.deepEqual(ttsConn.messages[1], {
      text,
      text_end: false,
      stream_id: ttsConn.messages[0].stream_id,
    });
  } finally {
    session.stop();
  }
}

await withMockServers(async ({ stt, tts }) => {
  // Target en accepts a regional tag (en-US) and ignores other languages.
  await assertTranslatedTokenLanguage({
    stt,
    tts,
    fromCode: 'hi',
    toCode: 'en',
    ignoredLanguage: 'fr',
    acceptedLanguage: 'en-US',
    text: 'Hello',
  });
  // Target bn accepts bn-BD.
  await assertTranslatedTokenLanguage({
    stt,
    tts,
    fromCode: 'en',
    toCode: 'bn',
    acceptedLanguage: 'bn-BD',
    text: 'নমস্কার',
  });
  // Aliases resolve to the same base language (fil -> tl).
  await assertTranslatedTokenLanguage({
    stt,
    tts,
    fromCode: 'en',
    toCode: 'tl',
    acceptedLanguage: 'fil-PH',
    text: 'Kumusta',
  });
  // Moldovan alias and underscore tags resolve through the shared helper.
  await assertTranslatedTokenLanguage({
    stt,
    tts,
    fromCode: 'en',
    toCode: 'ro',
    acceptedLanguage: 'mo',
    text: 'Bună',
  });
  await assertTranslatedTokenLanguage({
    stt,
    tts,
    fromCode: 'hi',
    toCode: 'bn',
    acceptedLanguage: 'bn_BD',
    text: 'নমস্কার',
  });
  // Hebrew legacy alias (iw -> he).
  await assertTranslatedTokenLanguage({
    stt,
    tts,
    fromCode: 'en',
    toCode: 'he',
    acceptedLanguage: 'iw',
    text: 'שלום',
  });
  // Missing token language is accepted.
  await assertTranslatedTokenLanguage({
    stt,
    tts,
    fromCode: 'hi',
    toCode: 'en',
    text: 'No language tag',
  });
});

// --- Options: valid overrides and invalid fallback ---
await withMockServers(async ({ stt, tts }) => {
  // Valid env overrides.
  {
    const { calls, callbacks } = createCallbacks();
    const session = sonioxProvider.createSession({
      fromLang: { code: 'hi' },
      toLang: { code: 'en-GB' },
      callbacks,
      env: {
        SONIOX_API_KEY: 'k',
        SONIOX_VOICE: 'Daniel',
        SONIOX_STT_MODEL: 'stt-rt-test',
        SONIOX_TTS_MODEL: 'tts-rt-test',
        SONIOX_ENDPOINT_LATENCY_LEVEL: '3',
        SONIOX_ENDPOINT_SENSITIVITY: '-0.2',
        SONIOX_MAX_ENDPOINT_DELAY_MS: '1200',
      },
      sttUrl: stt.url,
      ttsUrl: tts.url,
    });
    try {
      await session.start();
      const sttConn = await stt.waitForConnection(0);
      assert.equal(sttConn.request.headers.authorization, 'Bearer k');
      const config = await waitFor(() => sttConn.messages[0], 'override STT config');
      assert.equal(config.model, 'stt-rt-test');
      assert.equal(config.endpoint_latency_adjustment_level, 3);
      assert.equal(config.endpoint_sensitivity, -0.2);
      assert.equal(config.max_endpoint_delay_ms, 1200);
      assert.equal(config.language_hints[0], 'hi');
      assert.equal(config.translation.target_language, 'en');
      assert.equal('api_key' in config, false);

      sendJson(sttConn, { type: 'pong', id: 1 });
      await waitFor(() => calls.ready === 1, 'override ready');
      sendJson(sttConn, {
        tokens: [
          { text: 'Hi', is_final: true, translation_status: 'translation', language: 'en' },
        ],
      });
      await waitFor(() => calls.transcripts.length === 1, 'override transcript');
      const ttsConn = await tts.waitForConnection(0);
      assert.equal(ttsConn.request.headers.authorization, 'Bearer k');
      const ttsConfig = await waitFor(() => ttsConn.messages[0], 'override TTS config');
      assert.equal(ttsConfig.model, 'tts-rt-test');
      assert.equal(ttsConfig.voice, 'Daniel');
      assert.equal(ttsConfig.language, 'en');
      assert.equal(ttsConfig.audio_format, 'pcm_s16le');
      assert.equal(ttsConfig.sample_rate, 24000);
      assert.equal(typeof ttsConfig.stream_id, 'string');
      assertNoSecretsInConnection(sttConn, 'k');
      assertNoSecretsInConnection(ttsConn, 'k');
    } finally {
      session.stop();
    }
  }

  // Invalid env values fall back to defaults; env URLs are honored when the
  // explicit sttUrl/ttsUrl arguments are absent.
  {
    const sttIndex = stt.connections.length;
    const ttsIndex = tts.connections.length;
    const { calls, callbacks } = createCallbacks();
    const session = sonioxProvider.createSession({
      fromLang: { code: 'hi' },
      toLang: { code: 'en-GB' },
      callbacks,
      env: {
        SONIOX_API_KEY: 'test-key',
        SONIOX_STT_URL: stt.url,
        SONIOX_TTS_URL: tts.url,
        SONIOX_STT_MODEL: '   ',
        SONIOX_TTS_MODEL: '   ',
        SONIOX_VOICE: '   ',
        SONIOX_ENDPOINT_LATENCY_LEVEL: '9',
        SONIOX_ENDPOINT_SENSITIVITY: 'nope',
        SONIOX_MAX_ENDPOINT_DELAY_MS: '100',
      },
    });
    try {
      await session.start();
      const sttConn = await stt.waitForConnection(sttIndex);
      const config = await waitFor(() => sttConn.messages[0], 'fallback STT config');
      assert.equal(config.model, 'stt-rt-v6');
      assert.equal(config.endpoint_latency_adjustment_level, 2);
      assert.equal(config.endpoint_sensitivity, 0.3);
      assert.equal(config.max_endpoint_delay_ms, 1500);

      sendJson(sttConn, { type: 'pong', id: 1 });
      await waitFor(() => calls.ready === 1, 'fallback ready');
      sendJson(sttConn, {
        tokens: [
          { text: 'Hello', is_final: true, translation_status: 'translation', language: 'en' },
        ],
      });
      await waitFor(() => calls.transcripts.length === 1, 'fallback transcript');
      const ttsConn = await tts.waitForConnection(ttsIndex);
      const ttsConfig = await waitFor(() => ttsConn.messages[0], 'fallback TTS config');
      assert.equal(ttsConfig.model, 'tts-rt-v2');
      assert.equal(ttsConfig.voice, 'Adrian');
      assert.equal(ttsConfig.language, 'en');
    } finally {
      session.stop();
    }
  }
});

// --- Readiness from first non-error token response when pong is absent ---
await withMockServers(async ({ stt, tts }) => {
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
  });
  try {
    await session.start();
    const sttConn = await stt.waitForConnection();
    await waitFor(() => sttConn.messages.length >= 2, 'STT config and ping');
    sendJson(sttConn, {
      tokens: [
        { text: 'नमस्ते', is_final: true, translation_status: 'original', language: 'hi' },
      ],
    });
    await waitFor(
      () => calls.ready === 1 && calls.sourceTranscripts.length === 1,
      'token-response readiness'
    );
    assert.equal(calls.ready, 1);
    assert.deepEqual(calls.sourceTranscripts, ['नमस्ते']);
    assert.deepEqual(calls.transcripts, []);
    sendJson(sttConn, { type: 'pong', id: 1 });
    await delay(40);
    assert.equal(calls.ready, 1);
    assert.equal(tts.connections.length, 0);
  } finally {
    session.stop();
  }
});

// --- Error mapping: STT capacity and generic errors ---
async function runSttErrorCase({
  stt,
  tts,
  payload,
  expectedCode,
  expectedMessage,
}) {
  const sttIndex = stt.connections.length;
  const ttsIndex = tts.connections.length;
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
  });
  try {
    await session.start();
    const sttConn = await stt.waitForConnection(sttIndex);
    await waitFor(() => sttConn.messages.length >= 2, 'STT config and ping');
    sendJson(sttConn, payload);
    await waitFor(() => calls.errors.length === 1, 'onError');
    assert.equal(calls.errors[0].code, expectedCode);
    assert.equal(calls.errors[0].message, expectedMessage);
    const serialized = JSON.stringify(calls.errors);
    assert.equal(serialized.includes('test-key'), false);
    assert.equal(serialized.includes('raw detail'), false);
    assert.equal(serialized.includes('upstream'), false);
    assert.equal(serialized.includes('limit_exceeded'), false);
    assert.equal(serialized.includes('balance'), false);
    assert.equal(serialized.includes('concurrent'), false);
    assert.equal(serialized.includes('invalid_request'), false);
    await waitFor(() => sttConn.closed, 'STT closed after error');
    await delay(20);
    assert.equal(calls.errors.length, 1, 'onError once');
    assert.equal(calls.closed.length, 0, 'error must not fire onClosed');
    assert.equal(calls.ready, 0);
    assert.equal(tts.connections.length, ttsIndex, 'no TTS socket on STT error');
  } finally {
    session.stop();
  }
}

await withMockServers(async ({ stt, tts }) => {
  await runSttErrorCase({
    stt,
    tts,
    payload: {
      error_code: 429,
      error_type: 'limit_exceeded',
      error_message: 'raw detail upstream key=test-key',
    },
    expectedCode: 'TRANSLATION_CAPACITY',
    expectedMessage: CAPACITY_MESSAGE,
  });
  await runSttErrorCase({
    stt,
    tts,
    payload: {
      error_code: 402,
      error_type: 'organization_balance_exhausted',
      error_message: 'raw detail upstream',
    },
    expectedCode: 'TRANSLATION_CAPACITY',
    expectedMessage: CAPACITY_MESSAGE,
  });
  await runSttErrorCase({
    stt,
    tts,
    payload: {
      error_code: 403,
      error_type: 'organization_monthly_budget_exhausted',
      error_message: 'raw detail upstream',
    },
    expectedCode: 'TRANSLATION_CAPACITY',
    expectedMessage: CAPACITY_MESSAGE,
  });
  await runSttErrorCase({
    stt,
    tts,
    payload: {
      error_code: 400,
      error_type: 'project_monthly_budget_exhausted',
    },
    expectedCode: 'TRANSLATION_CAPACITY',
    expectedMessage: CAPACITY_MESSAGE,
  });
  await runSttErrorCase({
    stt,
    tts,
    payload: {
      error_code: 400,
      error_type: 'max_concurrent_connections_reached',
    },
    expectedCode: 'TRANSLATION_CAPACITY',
    expectedMessage: CAPACITY_MESSAGE,
  });
  await runSttErrorCase({
    stt,
    tts,
    payload: {
      error_code: 400,
      error_type: 'invalid_request',
      error_message: 'raw detail upstream key=test-key',
    },
    expectedCode: 'TRANSLATION_PROVIDER_ERROR',
    expectedMessage: PROVIDER_MESSAGE,
  });
});

// --- Error mapping and unexpected close: TTS ---
await withMockServers(async ({ stt, tts }) => {
  // TTS capacity error (402) with stream_id stops both sockets.
  {
    const { session, calls, sttConn, ttsConn } = await openTranslatedSession({
      stt,
      tts,
    });
    try {
      assert.equal(sttConn.closed, false);
      sendJson(ttsConn, {
        stream_id: ttsConn.messages[0].stream_id,
        error_code: 402,
        error_type: 'organization_balance_exhausted',
        error_message: 'raw detail upstream key=test-key token=secret',
      });
      await waitFor(() => calls.errors.length === 1, 'TTS capacity error');
      assert.equal(calls.errors[0].code, 'TRANSLATION_CAPACITY');
      assert.equal(calls.errors[0].message, CAPACITY_MESSAGE);
      const serialized = JSON.stringify(calls.errors);
      assert.equal(serialized.includes('test-key'), false);
      assert.equal(serialized.includes('secret'), false);
      assert.equal(serialized.includes('raw detail'), false);
      assert.equal(serialized.includes('balance'), false);
      assert.equal(calls.closed.length, 0);
      await waitFor(
        () => sttConn.closed && ttsConn.closed,
        'both sockets closed after TTS capacity error'
      );
      await delay(30);
      assert.equal(calls.errors.length, 1);
      assert.equal(calls.audio.length, 0);
    } finally {
      session.stop();
    }
  }

  // TTS generic error (optional stream_id omitted).
  {
    const { session, calls, sttConn, ttsConn } = await openTranslatedSession({
      stt,
      tts,
    });
    try {
      sendJson(ttsConn, {
        error_code: 400,
        error_type: 'invalid_request',
        error_message: 'raw detail upstream key=test-key',
      });
      await waitFor(() => calls.errors.length === 1, 'TTS generic error');
      assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
      assert.equal(calls.errors[0].message, PROVIDER_MESSAGE);
      const serialized = JSON.stringify(calls.errors);
      assert.equal(serialized.includes('test-key'), false);
      assert.equal(serialized.includes('raw detail'), false);
      assert.equal(serialized.includes('invalid_request'), false);
      assert.equal(calls.closed.length, 0);
      await waitFor(
        () => sttConn.closed && ttsConn.closed,
        'both sockets closed after TTS generic error'
      );
      await delay(20);
      assert.equal(calls.errors.length, 1);
    } finally {
      session.stop();
    }
  }

  // Unexpected TTS close before stop maps to generic onError once.
  {
    const { session, calls, sttConn, ttsConn } = await openTranslatedSession({
      stt,
      tts,
    });
    try {
      ttsConn.socket.close(1011, 'tts crashed');
      await waitFor(() => calls.errors.length === 1, 'TTS close error');
      assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
      assert.equal(calls.errors[0].message, PROVIDER_MESSAGE);
      assert.equal(calls.closed.length, 0);
      await waitFor(
        () => sttConn.closed && ttsConn.closed,
        'both sockets closed after TTS close'
      );
      await delay(20);
      assert.equal(calls.errors.length, 1);
    } finally {
      session.stop();
    }
  }
});

// --- STT unexpected close maps to sanitized onClosed ---
await withMockServers(async ({ stt, tts }) => {
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
  });
  try {
    await session.start();
    const sttConn = await stt.waitForConnection();
    await waitFor(() => sttConn.messages.length >= 2, 'STT config and ping');
    sendJson(sttConn, { type: 'pong', id: 1 });
    await waitFor(() => calls.ready === 1, 'onReady');
    sttConn.socket.close(1011, 'upstream dropped key=secret123 token=abc');
    await waitFor(() => calls.closed.length === 1, 'onClosed');
    assert.equal(calls.errors.length, 0);
    assert.equal(calls.closed[0].code, 1011);
    assert.match(calls.closed[0].reason, /\[redacted\]/);
    assert.equal(calls.closed[0].reason.includes('secret123'), false);
    assert.equal(calls.closed[0].reason.includes('token=abc'), false);
    assert.equal(calls.closed[0].reason.includes('test-key'), false);
    assert.ok(calls.closed[0].reason.length <= 160);
    await delay(30);
    assert.equal(calls.closed.length, 1);
    session.stop();
    assert.equal(calls.closed.length, 1);
  } finally {
    session.stop();
  }
});

// --- STT ping and TTS keepalive cadence (injectable intervals) ---
{
  const defaults = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
  });
  assert.equal(defaults.startTimeoutMs, 15000);
  assert.equal(defaults.sttPingIntervalMs, 5000);
  assert.equal(defaults.ttsKeepaliveIntervalMs, 20000);

  const invalid = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    startTimeoutMs: 0,
    sttPingIntervalMs: -5,
    ttsKeepaliveIntervalMs: 'nope',
  });
  assert.equal(invalid.startTimeoutMs, 15000);
  assert.equal(invalid.sttPingIntervalMs, 5000);
  assert.equal(invalid.ttsKeepaliveIntervalMs, 20000);
}

await withMockServers(async ({ stt, tts }) => {
  const sttIndex = stt.connections.length;
  const ttsIndex = tts.connections.length;
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
    sttPingIntervalMs: 20,
    ttsKeepaliveIntervalMs: 30,
  });
  try {
    await session.start();
    const sttConn = await stt.waitForConnection(sttIndex);
    await waitFor(
      () => sttConn.messages.filter((m) => m.type === 'ping').length >= 3,
      'repeated STT pings'
    );
    const pings = sttConn.messages.filter((m) => m.type === 'ping');
    pings.forEach((ping, index) => {
      assert.deepEqual(ping, { type: 'ping', id: index + 1 });
    });
    assert.equal(sttConn.messages[0].model, 'stt-rt-v6');

    sendJson(sttConn, { type: 'pong', id: 1 });
    await waitFor(() => calls.ready === 1, 'onReady');
    sendJson(sttConn, {
      tokens: [
        {
          text: 'Hello',
          is_final: true,
          translation_status: 'translation',
          language: 'en',
        },
      ],
    });
    await waitFor(() => calls.transcripts.length === 1, 'onTranscript');
    const ttsConn = await tts.waitForConnection(ttsIndex);
    await waitFor(
      () => ttsConn.messages.filter((m) => m.keep_alive === true).length >= 2,
      'repeated TTS keepalives'
    );
    const keepAlives = ttsConn.messages.filter((m) => m.keep_alive === true);
    for (const message of keepAlives) {
      assert.deepEqual(message, { keep_alive: true });
    }
  } finally {
    session.stop();
  }
});

// --- Startup timeout (injectable startTimeoutMs) ---
await withMockServers(async ({ stt, tts }) => {
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: stt.url,
    ttsUrl: tts.url,
    startTimeoutMs: 300,
  });
  try {
    await session.start();
    const sttConn = await stt.waitForConnection();
    await waitFor(() => sttConn.messages.length >= 2, 'STT config and ping');
    // Stay silent: no pong and no token response.
    await waitFor(
      () => calls.errors.length === 1,
      'SONIOX_START_TIMEOUT',
      3000
    );
    assert.equal(calls.errors[0].code, 'SONIOX_START_TIMEOUT');
    assert.equal(calls.errors[0].message, 'Translation provider startup timed out.');
    assert.equal(calls.ready, 0);
    assert.equal(calls.closed.length, 0);
    await waitFor(() => sttConn.closed, 'STT closed after timeout');
    assert.equal(tts.connections.length, 0);
    await delay(30);
    assert.equal(calls.errors.length, 1);
    session.stop();
    await delay(20);
    assert.equal(calls.errors.length, 1);
  } finally {
    session.stop();
  }
});

// --- Socket error/stop behavior with a fake WebSocket implementation ---
{
  FakeWebSocket.instances = [];
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: 'ws://127.0.0.1:9999',
    ttsUrl: 'ws://127.0.0.1:9999',
    WebSocketImpl: FakeWebSocket,
  });
  try {
    await session.start();
    assert.equal(FakeWebSocket.instances.length, 1);
    const ws = FakeWebSocket.instances[0];
    assert.equal(ws.url, 'ws://127.0.0.1:9999');
    assert.equal(ws.options.headers.Authorization, 'Bearer test-key');
    ws.open();
    assert.equal(ws.sent.length, 2);
    assert.equal(JSON.parse(ws.sent[0]).model, 'stt-rt-v6');
    assert.deepEqual(JSON.parse(ws.sent[1]), { type: 'ping', id: 1 });
    ws.emit(
      'error',
      Object.assign(new Error('socket failure key=test-key'), { code: 500 })
    );
    assert.equal(calls.errors.length, 1);
    assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
    assert.equal(calls.errors[0].message, PROVIDER_MESSAGE);
    const serialized = JSON.stringify(calls.errors);
    assert.equal(serialized.includes('test-key'), false);
    assert.equal(serialized.includes('socket failure'), false);
    assert.equal(calls.closed.length, 0);
    assert.equal(ws.readyState, 3);
    await delay(20);
    assert.equal(calls.errors.length, 1);
  } finally {
    session.stop();
  }
}

{
  FakeWebSocket.instances = [];
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: 'ws://127.0.0.1:9999',
    ttsUrl: 'ws://127.0.0.1:9999',
    WebSocketImpl: FakeWebSocket,
  });
  try {
    await session.start();
    const ws = FakeWebSocket.instances[0];
    ws.open();
    ws.emit(
      'close',
      1011,
      Buffer.from(`failed key=secret123 ${'x'.repeat(200)}`, 'utf8')
    );
    assert.equal(calls.closed.length, 1);
    assert.equal(calls.closed[0].code, 1011);
    assert.equal(calls.closed[0].reason.length, 160);
    assert.equal(calls.closed[0].reason.includes('secret123'), false);
    assert.equal(calls.closed[0].reason.includes('key='), false);
    assert.equal(calls.errors.length, 0);
  } finally {
    session.stop();
  }
}

{
  FakeWebSocket.instances = [];
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: 'ws://127.0.0.1:9999',
    ttsUrl: 'ws://127.0.0.1:9999',
    WebSocketImpl: FakeWebSocket,
    startTimeoutMs: 250,
  });
  await session.start();
  assert.equal(FakeWebSocket.instances.length, 1);
  session.stop();
  await delay(350);
  assert.equal(calls.errors.length, 0);
  assert.equal(calls.closed.length, 0);
  assert.equal(FakeWebSocket.instances[0].readyState, 3);
}

// --- Lazy TTS handshake timeout (stalled TCP peer never upgrades) ---
{
  const stalled = await startStalledTcpServer();
  try {
    await withMockServers(async ({ stt }) => {
      const { calls, callbacks } = createCallbacks();
      const session = sonioxProvider.createSession({
        fromLang: { code: 'hi' },
        toLang: { code: 'en-GB' },
        callbacks,
        env: { SONIOX_API_KEY: 'test-key' },
        sttUrl: stt.url,
        ttsUrl: stalled.url,
        startTimeoutMs: 300,
      });
      try {
        await session.start();
        const sttConn = await stt.waitForConnection();
        await waitFor(() => sttConn.messages.length >= 2, 'STT config and ping');
        sendJson(sttConn, { type: 'pong', id: 1 });
        await waitFor(() => calls.ready === 1, 'onReady');
        assert.equal(calls.ready, 1);

        sendJson(sttConn, {
          tokens: [
            { text: 'Hello', is_final: true, translation_status: 'translation', language: 'en' },
          ],
        });
        await waitFor(() => calls.transcripts.length === 1, 'onTranscript');
        await waitFor(
          () => stalled.sockets.length === 1,
          'stalled TTS TCP connect'
        );
        await waitFor(
          () => calls.errors.length === 1,
          'TTS handshake timeout',
          3000
        );
        assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
        assert.equal(calls.errors[0].message, PROVIDER_MESSAGE);
        const serialized = JSON.stringify(calls.errors);
        assert.equal(serialized.includes('test-key'), false);
        assert.equal(serialized.includes('ws://'), false);
        assert.equal(serialized.includes('127.0.0.1'), false);
        assert.equal(calls.closed.length, 0);
        assert.equal(calls.ready, 1);
        assert.equal(session.closed, true);
        assert.equal(session.ttsQueue.length, 0);

        await waitFor(() => sttConn.closed, 'STT closed after TTS timeout');
        await waitFor(
          () =>
            stalled.sockets.length > 0 &&
            stalled.sockets.every((entry) => entry.closed),
          'stalled TTS TCP socket closed',
          3000
        );
        const bytesAtFailure = stalled.receivedBytes();
        const rawPayload = Buffer.concat(
          stalled.sockets.flatMap((entry) => entry.chunks)
        ).toString('utf8');
        assert.equal(rawPayload.includes('"stream_id"'), false);
        assert.equal(rawPayload.includes('"model"'), false);
        assert.equal(rawPayload.includes('api_key'), false);

        // Late audio/events after failure cannot send or queue TTS frames.
        session.sendAudio(Buffer.from([1, 2, 3]));
        await delay(60);
        assert.equal(calls.errors.length, 1);
        assert.equal(calls.audio.length, 0);
        assert.equal(calls.transcripts.length, 1);
        assert.equal(session.ttsQueue.length, 0);
        assert.equal(stalled.receivedBytes(), bytesAtFailure);
        session.stop();
        assert.equal(calls.errors.length, 1);
      } finally {
        session.stop();
      }
    });
  } finally {
    await stalled.close();
  }
}

// --- Fake TTS that never opens: timeout, cleanup, late token ignored ---
{
  FakeWebSocket.instances = [];
  const { calls, callbacks } = createCallbacks();
  const session = sonioxProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { SONIOX_API_KEY: 'test-key' },
    sttUrl: 'ws://127.0.0.1:9999/stt',
    ttsUrl: 'ws://127.0.0.1:9999/tts',
    WebSocketImpl: FakeWebSocket,
    startTimeoutMs: 250,
  });
  try {
    await session.start();
    const stt = FakeWebSocket.instances[0];
    stt.open();
    stt.emit('message', Buffer.from(JSON.stringify({ type: 'pong', id: 1 })));
    assert.equal(calls.ready, 1);
    stt.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          tokens: [
            { text: 'Hello', is_final: true, translation_status: 'translation', language: 'en' },
          ],
        })
      )
    );
    assert.equal(calls.transcripts.length, 1);
    assert.equal(FakeWebSocket.instances.length, 2);
    const tts = FakeWebSocket.instances[1];
    assert.equal(tts.url, 'ws://127.0.0.1:9999/tts');
    assert.equal(tts.readyState, 0);
    assert.equal(tts.sent.length, 0);
    assert.equal(session.ttsQueue.length, 2);

    await waitFor(
      () => calls.errors.length === 1,
      'fake TTS connect timeout',
      3000
    );
    assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
    assert.equal(calls.errors[0].message, PROVIDER_MESSAGE);
    assert.equal(session.closed, true);
    assert.equal(session.ttsQueue.length, 0);
    assert.equal(stt.readyState, 3);
    assert.equal(tts.readyState, 3);

    // Subsequent tokens on the closed STT socket do nothing and leak no queue.
    stt.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          tokens: [
            { text: 'Again', is_final: true, translation_status: 'translation', language: 'en' },
          ],
        })
      )
    );
    await delay(30);
    assert.equal(calls.errors.length, 1);
    assert.equal(calls.transcripts.length, 1);
    assert.equal(FakeWebSocket.instances.length, 2);
    assert.equal(tts.sent.length, 0);
    assert.equal(session.ttsQueue.length, 0);
  } finally {
    session.stop();
  }
}

console.log(
  'OK: Soniox provider descriptor, mock STT/TTS WebSocket session, guards, errors and probe verified.'
);
