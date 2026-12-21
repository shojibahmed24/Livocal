/**
 * Guards the Palabra.ai provider adapter against a local mock WebSocket server.
 *
 * Runs entirely on 127.0.0.1 with an ephemeral port, so no Palabra key or
 * network access is required.
 *
 * Run: node scripts/test_palabra_provider.js
 */
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';

import { WebSocketServer } from 'ws';

import { APP_LANGUAGE_CODES } from '../services/translation/app_languages.js';
import { palabraProvider } from '../services/translation/providers/palabra.js';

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

async function withMockServer(run) {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const connections = [];

  wss.on('connection', (socket, request) => {
    const connection = {
      socket,
      request,
      messages: [],
      events: [],
      closed: false,
    };
    socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString('utf8'));
      connection.messages.push(message);
      connection.events.push({ kind: 'message', message });
    });
    socket.on('close', (code, reason) => {
      connection.closed = true;
      connection.events.push({
        kind: 'close',
        code,
        reason: reason.toString('utf8'),
      });
    });
    connections.push(connection);
  });

  await once(wss, 'listening');
  const { port } = wss.address();
  const server = {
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
  };

  try {
    await run(server);
  } finally {
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch (_) {}
    }
    await new Promise((resolve) => wss.close(() => resolve()));
  }
}

const audioFrames = (connection) =>
  connection.messages.filter(
    (message) => message.message_type === 'input_audio_data'
  );

// --- Descriptor ---
{
  assert.equal(palabraProvider.id, 'palabra');
  assert.equal(palabraProvider.displayName, 'Palabra.ai');
  assert.deepEqual(palabraProvider.requiredEnv, ['PALABRA_API_KEY']);
  assert.deepEqual(palabraProvider.limits, { concurrentStreams: 10 });

  const supported = palabraProvider.supportedCodes();
  assert.equal(supported.length, 47);
  assert.equal(supported.includes('hi'), true);
  assert.equal(supported.includes('en-GB'), true);
  assert.equal(supported.includes('bn'), false);
  assert.equal(supported.includes('bn-IN'), false);
  for (const code of supported) {
    assert.ok(APP_LANGUAGE_CODES.includes(code), `${code} is an app code`);
  }

  assert.equal(palabraProvider.supportsCode('hi'), true);
  assert.equal(palabraProvider.supportsCode('  hi  '), true);
  assert.equal(palabraProvider.supportsCode('en-GB'), true);
  assert.equal(palabraProvider.supportsCode('bn'), false);
  assert.equal(palabraProvider.supportsCode('  bn  '), false);
  assert.equal(palabraProvider.supportsCode('bn-IN'), false);
  assert.equal(palabraProvider.supportsCode(null), false);
  assert.equal(palabraProvider.supportsCode(undefined), false);
  assert.equal(palabraProvider.sourceCode('en-GB'), 'en');
  assert.equal(palabraProvider.targetCode('en-GB'), 'en-gb');
  assert.equal(palabraProvider.sourceCode('pt-PT'), 'pt');
  assert.equal(palabraProvider.targetCode('pt-PT'), 'pt-eu');
  assert.equal(palabraProvider.sourceCode('bn'), '');
  assert.equal(palabraProvider.targetCode('bn-IN'), '');

  const notes = palabraProvider.notes();
  assert.match(notes, /Bangla/i);
  assert.match(notes, /47/);
  assert.match(notes, /10/);
  assert.match(notes, /5/);

  assert.equal(palabraProvider.isConfigured({ PALABRA_API_KEY: 'k' }), true);
  assert.equal(palabraProvider.isConfigured({ PALABRA_API_KEY: '   ' }), false);
  assert.equal(palabraProvider.isConfigured({}), false);
}

// --- Missing key reports generic unavailability without connecting ---
{
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    callbacks,
    env: {},
  });
  await session.start();
  assert.equal(session.ws, null);
  assert.equal(calls.errors.length, 1);
  assert.deepEqual(calls.errors[0], {
    code: 'TRANSLATION_UNAVAILABLE',
    message: 'Translation is not available right now.',
  });
  assert.equal(session.closed, true);
}

// --- Probe (no network handshake) ---
{
  const noKey = await palabraProvider.probe({ env: {} });
  assert.equal(noKey.state, 'no_key');
  assert.equal(Number.isNaN(Date.parse(noKey.at)), false);

  const configured = await palabraProvider.probe({
    env: { PALABRA_API_KEY: 'k' },
  });
  assert.equal(configured.state, 'configured');
  assert.equal(Number.isNaN(Date.parse(configured.at)), false);
}

// --- Unsupported pair does not connect ---
await withMockServer(async (server) => {
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'bn' },
    toLang: { code: 'en' },
    callbacks,
    env: { PALABRA_API_KEY: 'k' },
    wsBaseUrl: server.url,
  });
  try {
    await session.start();
    await delay(60);
    assert.equal(calls.errors.length, 1);
    assert.equal(calls.errors[0].code, 'PALABRA_LANG_UNSUPPORTED');
    assert.equal(server.connections.length, 0);
    assert.equal(calls.ready, 0);
  } finally {
    session.stop();
  }
});

// --- Same-language family pair does not connect ---
await withMockServer(async (server) => {
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'en' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { PALABRA_API_KEY: 'k' },
    wsBaseUrl: server.url,
  });
  try {
    await session.start();
    await delay(60);
    assert.equal(server.connections.length, 0);
    assert.equal(calls.errors.length, 1);
    assert.equal(calls.errors[0].code, 'LANG_UNSUPPORTED');
    assert.equal(
      calls.errors[0].message,
      'Same-language calls use direct voice.'
    );
    assert.equal(calls.ready, 0);
  } finally {
    session.stop();
  }
});

// --- Happy path: handshake, chunking, output mapping, stop ---
await withMockServer(async (server) => {
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en-GB' },
    callbacks,
    env: { PALABRA_API_KEY: 'test-key' },
    wsBaseUrl: server.url,
  });

  try {
    await session.start();
    const connection = await server.waitForConnection();
    assert.equal(server.connections.length, 1);

    const requestUrl = new URL(
      connection.request.url,
      `ws://127.0.0.1:${server.port}`
    );
    assert.match(
      requestUrl.pathname,
      /\/[0-9a-f]{32}\/v1\/speech-to-speech\/stream$/
    );
    assert.equal(requestUrl.searchParams.get('token'), 'test-key');

    const setTask = await waitFor(
      () => connection.messages.find((m) => m.message_type === 'set_task'),
      'set_task'
    );
    assert.equal(setTask.message_type, 'set_task');
    assert.deepEqual(setTask.data.input_stream, {
      content_type: 'audio',
      source: {
        type: 'ws',
        format: 'pcm_s16le',
        sample_rate: 16000,
        channels: 1,
      },
    });
    assert.deepEqual(setTask.data.output_stream.target, {
      type: 'ws',
      format: 'pcm_s16le',
    });
    assert.equal(setTask.data.pipeline.transcription.source_language, 'hi');
    assert.equal(
      setTask.data.pipeline.transcription
        .segment_confirmation_silence_threshold,
      0.7
    );
    assert.equal(
      setTask.data.pipeline.translations[0].target_language,
      'en-gb'
    );
    const allowed = setTask.data.pipeline.allowed_message_types;
    assert.ok(Array.isArray(allowed));
    assert.deepEqual(allowed, [
      'translated_transcription',
      'partial_transcription',
      'validated_transcription',
    ]);
    assert.equal(
      allowed.includes('partial_translated_transcription'),
      false,
      'discarded partial translated transcription must not be requested'
    );

    // Audio before task_status ack must be dropped, not queued or sent.
    session.sendAudio(Buffer.alloc(10240, 7));
    await delay(60);
    assert.equal(audioFrames(connection).length, 0);

    connection.socket.send(
      JSON.stringify({
        message_type: 'task_status',
        data: {
          command: 'set_task',
          event: 'started',
          task_status: 'running',
        },
      })
    );
    await waitFor(() => calls.ready === 1, 'onReady');
    assert.equal(calls.ready, 1);

    // Repeated running task_status must not fire onReady again.
    connection.socket.send(
      JSON.stringify({
        message_type: 'task_status',
        data: {
          command: 'set_task',
          event: 'updated',
          task_status: 'running',
        },
      })
    );
    await delay(40);
    assert.equal(calls.ready, 1);
    // Pre-ack audio was dropped, so nothing is flushed on ready either.
    assert.equal(audioFrames(connection).length, 0);

    // Chunking: 10240-byte frames, leftover bytes carry over.
    session.sendAudio(Buffer.alloc(6000, 1));
    await delay(60);
    assert.equal(audioFrames(connection).length, 0, 'no frame under 10240');

    session.sendAudio(Buffer.alloc(6000, 2));
    const firstFrame = await waitFor(
      () => audioFrames(connection)[0],
      'first audio frame'
    );
    assert.equal(audioFrames(connection).length, 1);
    const firstChunk = Buffer.from(firstFrame.data.data, 'base64');
    assert.equal(firstChunk.length, 10240);
    assert.deepEqual(
      firstChunk,
      Buffer.concat([Buffer.alloc(6000, 1), Buffer.alloc(4240, 2)])
    );

    session.sendAudio(Buffer.alloc(10240, 3));
    const secondFrame = await waitFor(
      () => audioFrames(connection)[1],
      'second audio frame'
    );
    const secondChunk = Buffer.from(secondFrame.data.data, 'base64');
    assert.equal(secondChunk.length, 10240);
    assert.deepEqual(
      secondChunk,
      Buffer.concat([Buffer.alloc(1760, 2), Buffer.alloc(8480, 3)])
    );

    // Output mapping.
    connection.socket.send(
      JSON.stringify({
        message_type: 'output_audio_data',
        data: {
          data: Buffer.from([9, 8, 7]).toString('base64'),
          last_chunk: false,
        },
      })
    );
    await waitFor(() => calls.audio.length === 1, 'onAudio');
    assert.ok(Buffer.isBuffer(calls.audio[0]));
    assert.deepEqual(calls.audio[0], Buffer.from([9, 8, 7]));

    connection.socket.send(
      JSON.stringify({
        message_type: 'translated_transcription',
        data: { transcription: { text: 'hello' } },
      })
    );
    await waitFor(() => calls.transcripts.length === 1, 'onTranscript');
    assert.deepEqual(calls.transcripts, ['hello']);

    connection.socket.send(
      JSON.stringify({
        message_type: 'partial_translated_transcription',
        data: { transcription: { text: 'hel' } },
      })
    );
    await delay(60);
    assert.deepEqual(calls.transcripts, ['hello']);
    assert.equal(calls.partials.length, 0);

    connection.socket.send(
      JSON.stringify({
        message_type: 'validated_transcription',
        data: { transcription: { text: 'नमस्ते' } },
      })
    );
    await waitFor(
      () => calls.sourceTranscripts.length === 1,
      'onSourceTranscript'
    );
    assert.deepEqual(calls.sourceTranscripts, ['नमस्ते']);

    // Also verifies string-wrapped `data` is unwrapped.
    connection.socket.send(
      JSON.stringify({
        message_type: 'partial_transcription',
        data: JSON.stringify({ transcription: { text: 'नम' } }),
      })
    );
    await waitFor(() => calls.partials.length === 1, 'onPartial');
    assert.deepEqual(calls.partials, ['नम']);

    // Stop: end_task before close, no callbacks after stop.
    session.stop();
    await waitFor(
      () => connection.messages.some((m) => m.message_type === 'end_task'),
      'end_task'
    );
    await waitFor(() => connection.closed, 'server observes close');
    const endTask = connection.messages.find(
      (m) => m.message_type === 'end_task'
    );
    assert.deepEqual(endTask, {
      message_type: 'end_task',
      data: { force: true },
    });
    const endTaskIndex = connection.events.findIndex(
      (event) =>
        event.kind === 'message' && event.message.message_type === 'end_task'
    );
    const closeIndex = connection.events.findIndex(
      (event) => event.kind === 'close'
    );
    assert.ok(endTaskIndex >= 0);
    assert.ok(closeIndex > endTaskIndex);

    const snapshot = {
      ready: calls.ready,
      audio: calls.audio.length,
      transcripts: calls.transcripts.length,
      sourceTranscripts: calls.sourceTranscripts.length,
      partials: calls.partials.length,
      errors: calls.errors.length,
      closed: calls.closed.length,
      messages: connection.messages.length,
    };
    session.sendAudio(Buffer.alloc(10240, 9));
    await delay(60);
    assert.equal(calls.ready, snapshot.ready);
    assert.equal(calls.audio.length, snapshot.audio);
    assert.equal(calls.transcripts.length, snapshot.transcripts);
    assert.equal(calls.sourceTranscripts.length, snapshot.sourceTranscripts);
    assert.equal(calls.partials.length, snapshot.partials);
    assert.equal(calls.errors.length, snapshot.errors);
    assert.equal(calls.closed.length, snapshot.closed);
    assert.equal(connection.messages.length, snapshot.messages);
    session.stop();
  } finally {
    session.stop();
  }
});

// --- Upstream error mapping: capacity ---
await withMockServer(async (server) => {
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    callbacks,
    env: { PALABRA_API_KEY: 'test-key' },
    wsBaseUrl: server.url,
  });
  try {
    await session.start();
    const connection = await server.waitForConnection();
    await waitFor(
      () => connection.messages.some((m) => m.message_type === 'set_task'),
      'set_task'
    );
    connection.socket.send(
      JSON.stringify({
        message_type: 'error',
        data: { code: 'X', desc: 'too many concurrent sessions' },
      })
    );
    await waitFor(() => calls.errors.length === 1, 'capacity onError');
    assert.equal(calls.errors[0].code, 'TRANSLATION_CAPACITY');
    assert.equal(
      calls.errors[0].message,
      'Translation capacity is full. The call continues with direct voice.'
    );
    assert.equal(calls.errors[0].message.includes('too many'), false);
    assert.equal(calls.errors[0].message.includes('concurrent'), false);
    assert.equal(calls.errors[0].message.includes('test-key'), false);
    assert.equal(calls.closed.length, 0);
  } finally {
    session.stop();
  }
});

// --- Upstream error mapping: generic ---
await withMockServer(async (server) => {
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    callbacks,
    env: { PALABRA_API_KEY: 'test-key' },
    wsBaseUrl: server.url,
  });
  try {
    await session.start();
    const connection = await server.waitForConnection();
    await waitFor(
      () => connection.messages.some((m) => m.message_type === 'set_task'),
      'set_task'
    );
    connection.socket.send(
      JSON.stringify({
        message_type: 'error',
        data: { code: 'X', desc: 'unexpected upstream failure token=test-key' },
      })
    );
    await waitFor(() => calls.errors.length === 1, 'generic onError');
    assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
    assert.equal(
      calls.errors[0].message,
      'Translation provider error occurred. Please try again.'
    );
    assert.equal(calls.errors[0].message.includes('unexpected'), false);
    assert.equal(calls.errors[0].message.includes('test-key'), false);
    assert.equal(calls.closed.length, 0);
  } finally {
    session.stop();
  }
});

// --- Server-initiated close maps to onClosed ---
await withMockServer(async (server) => {
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    callbacks,
    env: { PALABRA_API_KEY: 'test-key' },
    wsBaseUrl: server.url,
  });
  try {
    await session.start();
    const connection = await server.waitForConnection();
    await waitFor(
      () => connection.messages.some((m) => m.message_type === 'set_task'),
      'set_task'
    );
    connection.socket.close(1000, 'server done');
    await waitFor(() => calls.closed.length === 1, 'onClosed');
    assert.deepEqual(calls.closed, [{ code: 1000, reason: 'server done' }]);
    assert.equal(calls.errors.length, 0);
  } finally {
    session.stop();
  }
});

// --- Startup timeout (injectable startTimeoutMs) ---
{
  const defaultSession = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
  });
  assert.equal(defaultSession.startTimeoutMs, 15000);
  const fallbackSession = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    startTimeoutMs: 0,
  });
  assert.equal(fallbackSession.startTimeoutMs, 15000);
}
await withMockServer(async (server) => {
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    callbacks,
    env: { PALABRA_API_KEY: 'test-key' },
    wsBaseUrl: server.url,
    startTimeoutMs: 150,
  });
  try {
    await session.start();
    const connection = await server.waitForConnection();
    await waitFor(
      () => connection.messages.some((m) => m.message_type === 'set_task'),
      'set_task'
    );
    // Stay silent: never acknowledge set_task with task_status running.
    await waitFor(() => calls.errors.length === 1, 'startup timeout', 2500);
    assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
    assert.equal(
      calls.errors[0].message,
      'Translation provider startup timed out.'
    );
    assert.equal(calls.ready, 0);
    assert.equal(calls.closed.length, 0);
    await waitFor(() => connection.closed, 'socket closed after timeout');
    await delay(60);
    assert.equal(calls.errors.length, 1);
    assert.equal(session.closed, true);
    assert.equal(session.ws, null);
    assert.equal(session.audioBuffer.length, 0);
    session.stop();
    assert.equal(calls.errors.length, 1);
  } finally {
    session.stop();
  }
});

class FakePalabraWebSocket extends EventEmitter {
  static instances = [];

  static reset() {
    FakePalabraWebSocket.instances = [];
  }

  constructor(url) {
    super();
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    this.closed = false;
    this.throwOnSend = false;
    FakePalabraWebSocket.instances.push(this);
  }

  send(data) {
    if (this.throwOnSend) {
      throw new Error('send failed key=SECRET token=test-key');
    }
    this.sent.push(String(data));
  }

  close() {
    this.closed = true;
    this.readyState = 3;
  }
}

// --- Audio send failure stops safely without unbounded buffering ---
{
  FakePalabraWebSocket.reset();
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    callbacks,
    env: { PALABRA_API_KEY: 'test-key' },
    WebSocketImpl: FakePalabraWebSocket,
  });
  await session.start();
  assert.equal(FakePalabraWebSocket.instances.length, 1);
  const ws = FakePalabraWebSocket.instances[0];
  assert.equal(ws.readyState, 0);
  ws.readyState = 1; // WebSocket.OPEN
  ws.emit('open');
  assert.equal(ws.sent.length, 1);
  assert.equal(JSON.parse(ws.sent[0]).message_type, 'set_task');
  ws.emit(
    'message',
    JSON.stringify({
      message_type: 'task_status',
      data: {
        command: 'set_task',
        event: 'started',
        task_status: 'running',
      },
    })
  );
  assert.equal(calls.ready, 1);

  // A partial chunk stays buffered until the next chunk forms a full frame.
  session.sendAudio(Buffer.alloc(6000, 1));
  assert.equal(session.audioBuffer.length, 6000);
  ws.throwOnSend = true;
  session.sendAudio(Buffer.alloc(6000, 2));

  assert.equal(calls.errors.length, 1);
  assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
  assert.equal(
    calls.errors[0].message,
    'Translation provider error occurred. Please try again.'
  );
  const serialized = JSON.stringify(calls.errors);
  assert.equal(serialized.includes('SECRET'), false);
  assert.equal(serialized.includes('test-key'), false);
  assert.equal(session.closed, true);
  assert.equal(session.ws, null);
  assert.equal(session.audioBuffer.length, 0);
  assert.equal(ws.closed, true);
  assert.equal(ws.sent.length, 1);

  // Further audio after the failure is ignored; error fires only once.
  for (let i = 0; i < 20; i += 1) {
    session.sendAudio(Buffer.alloc(10240, 3));
  }
  assert.equal(session.audioBuffer.length, 0);
  assert.equal(calls.errors.length, 1);
  assert.equal(ws.sent.length, 1);
  session.stop();
  assert.equal(calls.errors.length, 1);
}

// --- Socket error path is generic and never leaks the token ---
{
  FakePalabraWebSocket.reset();
  const { calls, callbacks } = createCallbacks();
  const session = palabraProvider.createSession({
    fromLang: { code: 'hi' },
    toLang: { code: 'en' },
    callbacks,
    env: { PALABRA_API_KEY: 'test-key' },
    WebSocketImpl: FakePalabraWebSocket,
  });
  await session.start();
  const ws = FakePalabraWebSocket.instances[0];
  ws.emit('error', new Error('boom key=SECRET token=test-key'));
  assert.equal(calls.errors.length, 1);
  assert.equal(calls.errors[0].code, 'TRANSLATION_PROVIDER_ERROR');
  assert.equal(
    calls.errors[0].message,
    'Translation provider error occurred. Please try again.'
  );
  const serialized = JSON.stringify(calls.errors);
  assert.equal(serialized.includes('SECRET'), false);
  assert.equal(serialized.includes('test-key'), false);
  assert.equal(serialized.includes('boom'), false);
  assert.equal(session.closed, true);
  assert.equal(session.ws, null);
  assert.equal(ws.closed, true);
  assert.equal(calls.closed.length, 0);
  ws.emit('error', new Error('again'));
  ws.emit('close', 1011, 'late');
  assert.equal(calls.errors.length, 1);
  assert.equal(calls.closed.length, 0);
}

console.log(
  'OK: Palabra provider descriptor, mock WebSocket session, and probe verified.'
);
