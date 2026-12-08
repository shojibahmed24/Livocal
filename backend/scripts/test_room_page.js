import assert from 'node:assert/strict';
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
console.log('room page checks passed');
