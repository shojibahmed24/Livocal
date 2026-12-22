import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.ok(
  /const LIVE_WS_MAX_PAYLOAD = 256 \* 1024;/.test(source),
  'live WS payload cap defined'
);
assert.ok(
  /const ROOM_WS_MAX_PAYLOAD = 64 \* 1024;/.test(source),
  'room WS payload cap defined'
);
assert.ok(
  /new WebSocketServer\(\{\s*noServer: true,\s*maxPayload: LIVE_WS_MAX_PAYLOAD\s*,?\s*\}\)/.test(
    source
  ),
  'live WS server sets maxPayload'
);
assert.ok(
  /new WebSocketServer\(\{\s*noServer: true,\s*maxPayload: ROOM_WS_MAX_PAYLOAD\s*,?\s*\}\)/.test(
    source
  ),
  'room WS server sets maxPayload'
);
assert.ok(
  /target\.bufferedAmount > MAX_WS_BUFFERED_BYTES/.test(source),
  'translation frames check backpressure'
);

console.log('WS limit checks passed');
