import assert from 'node:assert/strict';
import { createJoinRoomService, JOIN_ROOM_TTL_MS } from '../services/rooms/join_rooms.js';

const NOW = Date.parse('2026-01-02T00:00:00.000Z');
const SECRET = 'test-join-secret';

function makeHarness({ firestore = null, nowValue = { t: NOW }, logger = console } = {}) {
  const calls = { registrySets: [], mergeSets: [], lookups: [] };
  const svc = createJoinRoomService({
    getFirestore: () => firestore,
    secret: SECRET,
    now: () => nowValue.t,
    logger,
    fieldValue: { serverTimestamp: () => ({ __serverTimestamp: true }) },
    TimestampImpl: { fromMillis: (ms) => ({ __millis: ms }) },
  });
  return { svc, calls, nowValue };
}

{
  const { svc, nowValue } = makeHarness();
  assert.equal(JOIN_ROOM_TTL_MS, 2 * 60 * 60 * 1000);
  const host = svc.signJoinToken('room-1', 'host');
  const guest = svc.signJoinToken('room-1', 'guest', 60);
  assert.deepEqual(svc.verifyJoinToken(host), { roomId: 'room-1', role: 'host' });
  assert.deepEqual(svc.verifyJoinToken(guest), { roomId: 'room-1', role: 'guest' });
  assert.equal(svc.verifyJoinToken(`${host}x`), null);
  assert.equal(svc.verifyJoinToken('bad'), null);
  assert.equal(svc.verifyJoinToken(svc.signJoinToken('r', 'admin')), null);
  nowValue.t += 60 * 1000 + 1;
  assert.equal(svc.verifyJoinToken(guest), null);
  assert.deepEqual(svc.verifyJoinToken(host), { roomId: 'room-1', role: 'host' });
}

{
  const { svc } = makeHarness();
  const room = svc.memoryRoom('r1', '', null, '', '');
  assert.equal(room.hostName, 'Livocal');
  assert.equal(room.expires, NOW + JOIN_ROOM_TTL_MS);
  assert.equal(room.slug, '');
  assert.equal(room.hostUid, '');
  svc.memoryRoom('r1', 'Other', NOW + 100, 'slug-1', 'u1');
  assert.equal(room.hostName, 'Livocal');
  assert.equal(room.slug, 'slug-1');
  assert.equal(room.hostUid, 'u1');
  assert.equal(room.expires, NOW + JOIN_ROOM_TTL_MS);
}

{
  const { svc } = makeHarness();
  const result = await svc.getOrCreateJoinRoom('slug-a', 'Host A', 'u1');
  assert.match(result.roomId, /^[a-f0-9]{18}$/);
  assert.equal(result.hostName, 'Host A');
  assert.equal(result.hostUid, 'u1');
  assert.equal(result.expires, NOW + JOIN_ROOM_TTL_MS);
  assert.deepEqual(svc.joinRooms.get(result.roomId), {
    host: null,
    guest: null,
    hostName: 'Host A',
    expires: NOW + JOIN_ROOM_TTL_MS,
    slug: 'slug-a',
    hostUid: 'u1',
  });
  const second = await svc.getOrCreateJoinRoom('slug-a', '', '');
  assert.notEqual(second.roomId, result.roomId);
  assert.equal(second.hostName, 'Livocal');
}

{
  const activeDocs = [
    {
      id: 'expired',
      data: () => ({ hostName: 'Old', expiresAt: { toMillis: () => NOW - 1 } }),
    },
    {
      id: 'active-long',
      data: () => ({
        hostName: '',
        expiresAt: { toMillis: () => NOW + 5000 },
      }),
    },
    {
      id: 'active-short',
      data: () => ({
        hostName: 'Short',
        hostUid: 'u-short',
        expiresAt: { toMillis: () => NOW + 1000 },
      }),
    },
  ];
  let queryArgs;
  let mergeSet;
  const firestore = {
    collection(name) {
      assert.equal(name, 'join_rooms');
      return {
        where(field, op, value) {
          queryArgs = [field, op, value];
          return {
            limit(count) {
              assert.equal(count, 5);
              return {
                async get() {
                  return {
                    forEach(fn) {
                      activeDocs.forEach(fn);
                    },
                  };
                },
              };
            },
          };
        },
        doc(id) {
          return {
            async set(data, options) {
              mergeSet = { id, data, options };
            },
            async get() {
              return { exists: false };
            },
          };
        },
      };
    },
  };
  const { svc } = makeHarness({ firestore });
  const room = await svc.getOrCreateJoinRoom('slug-b', 'Fallback', 'u2');
  assert.deepEqual(queryArgs, ['slug', '==', 'slug-b']);
  assert.deepEqual(room, {
    roomId: 'active-long',
    hostName: 'Fallback',
    hostUid: 'u2',
    expires: NOW + 5000,
  });
  assert.equal(mergeSet, undefined);
  assert.equal(svc.joinRooms.get('active-long').hostName, 'Fallback');
}

{
  let createdPayload;
  const firestore = {
    collection(name) {
      assert.equal(name, 'join_rooms');
      return {
        where() {
          return {
            limit() {
              return {
                async get() {
                  return { forEach() {} };
                },
              };
            },
          };
        },
        doc(id) {
          calls.lookups.push(id);
          return {
            async set(data) {
              createdPayload = { id, data };
            },
            async get() {
              return { exists: false };
            },
          };
        },
      };
    },
  };
  const calls = { lookups: [] };
  const { svc } = makeHarness({ firestore });
  const room = await svc.getOrCreateJoinRoom('slug-c', '', '');
  assert.equal(room.hostName, 'Livocal');
  assert.equal(room.hostUid, '');
  assert.equal(createdPayload.id, room.roomId);
  assert.equal(createdPayload.data.slug, 'slug-c');
  assert.equal(createdPayload.data.roomId, room.roomId);
  assert.equal(createdPayload.data.hostName, 'Livocal');
  assert.equal(createdPayload.data.hostUid, '');
  assert.deepEqual(createdPayload.data.createdAt, { __serverTimestamp: true });
  assert.deepEqual(createdPayload.data.expiresAt, {
    __millis: NOW + JOIN_ROOM_TTL_MS,
  });
}

{
  const warnings = [];
  const failingFirestore = {
    collection() {
      return {
        where() {
          return {
            limit() {
              return {
                async get() {
                  throw new Error('registry down');
                },
              };
            },
          };
        },
      };
    },
  };
  const { svc } = makeHarness({
    firestore: failingFirestore,
    logger: { warn: (...args) => warnings.push(args) },
  });
  const room = await svc.getOrCreateJoinRoom('slug-d', 'Host D', 'u4');
  assert.match(room.roomId, /^[a-f0-9]{18}$/);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], '[GuestRoom] registry unavailable:');
  assert.equal(warnings[0][1], 'registry down');
}

{
  const warnings = [];
  const firestore = {
    collection() {
      return {
        doc(id) {
          if (id === 'missing') {
            return { async get() { return { exists: false }; } };
          }
          if (id === 'expired') {
            return {
              async get() {
                return {
                  exists: true,
                  data: () => ({ hostName: 'Old', expiresAt: 0 }),
                };
              },
            };
          }
          if (id === 'active') {
            return {
              async get() {
                return {
                  exists: true,
                  data: () => ({
                    hostName: 'Active',
                    hostUid: 'u5',
                    slug: 's5',
                    expiresAt: NOW + 1000,
                  }),
                };
              },
            };
          }
          if (id === 'broken') {
            return {
              async get() {
                throw new Error('load failed');
              },
            };
          }
          throw new Error('unexpected id');
        },
      };
    },
  };
  const { svc } = makeHarness({
    firestore,
    logger: { warn: (...args) => warnings.push(args) },
  });
  assert.equal(await svc.loadJoinRoom('missing'), null);
  assert.equal(await svc.loadJoinRoom('expired'), null);
  assert.equal(await svc.loadJoinRoom('broken'), null);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], '[GuestRoom] room load failed:');
  const active = await svc.loadJoinRoom('active');
  assert.equal(active.hostName, 'Active');
  assert.equal(active.hostUid, 'u5');
  assert.equal(active.slug, 's5');
  assert.equal(active.expires, NOW + 1000);
  assert.equal(await svc.loadJoinRoom('active'), active);
}

{
  const { svc, nowValue } = makeHarness();
  const expiredEmpty = svc.memoryRoom('empty', 'H', NOW - 1, '', '');
  const expiredHost = svc.memoryRoom('hosted', 'H', NOW - 1, '', '');
  expiredHost.host = { readyState: 1 };
  const future = svc.memoryRoom('future', 'H', NOW + 10000, '', '');
  assert.ok(expiredEmpty && expiredHost && future);
  svc.sweepExpiredJoinRooms();
  assert.equal(svc.joinRooms.has('empty'), false);
  assert.equal(svc.joinRooms.has('hosted'), true);
  assert.equal(svc.joinRooms.has('future'), true);
}

console.log('join room service checks passed');
