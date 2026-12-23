import assert from 'node:assert/strict';
import { roomLang, ROOM_LANGS } from '../services/rooms/room_lang.js';

assert.deepEqual(
  [...ROOM_LANGS].sort(),
  ['ar', 'bn', 'de', 'en', 'es', 'fr', 'hi']
);
assert.equal(roomLang({ query: { lang: 'AR' }, headers: {} }), 'ar');
assert.equal(
  roomLang({ query: { lang: 'xx' }, headers: { 'accept-language': 'fr-FR, de;q=0.8' } }),
  'fr'
);
assert.equal(
  roomLang({ query: {}, headers: { 'accept-language': 'de-DE' } }),
  'de'
);
assert.equal(
  roomLang({ query: {}, headers: { 'accept-language': 'ja-JP' } }),
  'en'
);
assert.equal(roomLang({ query: {}, headers: {} }), 'en');

console.log('room language checks passed');
