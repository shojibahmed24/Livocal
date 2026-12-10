/**
 * Guards peer routing for translated call audio.
 *
 * Each phone owns one Gemini session (its mic -> peer language). The translated
 * output must go to the peer's relay socket, never back to the speaker. A
 * standalone interpreter (no callId) still plays locally.
 *
 * Run: node scripts/test_translation_routing.js
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { selectTranslationTarget } from '../services/translation/routing.js';

const open = () => true;
const closed = () => false;
const caller = { id: 'caller' };
const callee = { id: 'callee' };
const session = { clientWs: caller, calleeWs: callee };

// Caller speaks: output belongs to the callee.
assert.equal(
  selectTranslationTarget({
    session,
    clientWs: caller,
    activeCallId: 'call-1',
    isOpen: open,
  }),
  callee
);

// Callee speaks: output belongs to the caller.
assert.equal(
  selectTranslationTarget({
    session,
    clientWs: callee,
    activeCallId: 'call-1',
    isOpen: open,
  }),
  caller
);

// Peer not connected yet: never send the speaker their own translation.
assert.equal(
  selectTranslationTarget({
    session: { clientWs: caller, calleeWs: null },
    clientWs: caller,
    activeCallId: 'call-1',
    isOpen: open,
  }),
  null
);

// Peer socket closed: drop instead of echoing to the speaker.
assert.equal(
  selectTranslationTarget({
    session,
    clientWs: caller,
    activeCallId: 'call-1',
    isOpen: closed,
  }),
  null
);

// Standalone interpreter has no peer and plays locally.
assert.equal(
  selectTranslationTarget({
    session: null,
    clientWs: caller,
    activeCallId: null,
    isOpen: open,
  }),
  caller
);

// The relay must use the helper for both providers and never send the
// translated stream straight back to the speaker.
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.match(serverSource, /sendTranslationFrame\(\{/);
assert.match(serverSource, /pendingCalleeSockets/);
assert.doesNotMatch(
  serverSource,
  /clientWs\.send\(\s*JSON\.stringify\(\{\s*type: 'audio_out'/
);

console.log('OK: translated audio routes to the peer, never back to the speaker.');
