import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderRoomPage } from '../pages/room_page.js';

const bn = renderRoomPage({
  role: 'guest',
  roomId: 'room1',
  token: 'token1',
  peerName: 'Shojib',
  guestUrl: '',
  lang: 'bn',
  nonce: 'nonce-bn',
});

assert.ok(bn.includes('lang="bn"'), 'Bangla lang attribute');
assert.ok(bn.includes('dir="ltr"'), 'Bangla is LTR');
assert.ok(bn.includes('nonce="nonce-bn"'), 'inline script carries the nonce');
assert.ok(bn.includes('কলে যোগ দিন'), 'Bangla join button');
assert.ok(bn.includes('মাইক্রোফোন চালু করুন'), 'Bangla microphone button');
assert.ok(bn.includes('শুধু ভয়েস'), 'Bangla voice-only note');

const ar = renderRoomPage({
  role: 'host',
  roomId: 'room2',
  token: 'token2',
  peerName: 'Shojib',
  guestUrl: 'https://livocal.app/join/x',
  lang: 'ar',
  nonce: 'nonce-ar',
});

assert.ok(ar.includes('lang="ar"'), 'Arabic lang attribute');
assert.ok(ar.includes('dir="rtl"'), 'Arabic is RTL');
assert.ok(ar.includes('غرفة الضيف'), 'Arabic guest room copy');
assert.ok(ar.includes('رابط الضيف'), 'Arabic guest link label');

const fallback = renderRoomPage({
  role: 'guest',
  roomId: 'room3',
  token: 'token3',
  peerName: 'Shojib',
  lang: 'unknown',
});

assert.ok(fallback.includes('Join call'), 'unknown language falls back to English');

// Browser signaling waits for host-ready, serializes messages (answer before
// ICE candidates) and never sends an offer before a host socket exists.
assert.ok(bn.includes('signalQueue = signalQueue'), 'signals are serialized');
assert.ok(bn.includes('await sendOffer()'), 'host-ready creates the offer');
assert.equal(
  bn.includes("if (ROLE === 'guest') sendOffer();"),
  false,
  'guest must not send an offer on socket open before host-ready'
);

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const roomWsStart = serverSource.indexOf("roomWss.on('connection'");
const roomWsEnd = serverSource.indexOf('let activeSessionsCount', roomWsStart);
assert.ok(roomWsStart > 0 && roomWsEnd > roomWsStart);
const roomWsBlock = serverSource.slice(roomWsStart, roomWsEnd);
assert.match(
  roomWsBlock,
  /socket\.on\('message'[\s\S]{0,900}socket\.on\('close'[\s\S]{0,900}await takeBuyerForGuestToken/,
  'room socket listeners must be attached before awaiting buyer metadata'
);
assert.match(
  roomWsBlock,
  /other\.send\(JSON\.stringify\(\{ type: 'peer-joined' \}\)\);\s*socket\.send\(JSON\.stringify\(\{ type: 'host-ready' \}\)\);/,
  'joining guest must receive host-ready when the host is already present'
);
assert.match(
  roomWsBlock,
  /other\.send\(JSON\.stringify\(\{ type: 'host-ready' \}\)\);\s*socket\.send\(JSON\.stringify\(\{ type: 'peer-joined' \}\)\);/,
  'connecting host must send host-ready to the waiting guest'
);
console.log('room page checks passed');
