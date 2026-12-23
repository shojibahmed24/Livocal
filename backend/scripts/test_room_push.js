import assert from 'node:assert/strict';
import { createRoomIncomingCallPush } from '../services/rooms/room_push.js';

function makeHarness(overrides = {}) {
  const calls = [];
  const logs = [];
  const warnings = [];
  const service = createRoomIncomingCallPush({
    getFirestore: () => ({ name: 'db' }),
    getMessaging: () => ({ name: 'fcm' }),
    signJoinToken: (roomId, role) => `${roomId}-${role}-token`,
    canonicalOrigin: 'https://livocal.app',
    sendPushToUser: async (uid, payload) => {
      calls.push({ uid, payload });
    },
    now: () => 1767312000000,
    logger: {
      log: (...args) => logs.push(args),
      warn: (...args) => warnings.push(args),
    },
    ...overrides,
  });
  return { service, calls, logs, warnings };
}

{
  const { service, calls } = makeHarness();
  await service.sendRoomIncomingCallPush({ roomId: 'r1' });
  await service.sendRoomIncomingCallPush(null);
  await service.sendRoomIncomingCallPush({ roomId: 'r1' });
  const noDb = makeHarness({ getFirestore: () => null });
  await noDb.service.sendRoomIncomingCallPush({ hostUid: 'u1', roomId: 'r1' });
  const noFcm = makeHarness({ getMessaging: () => null });
  await noFcm.service.sendRoomIncomingCallPush({ hostUid: 'u1', roomId: 'r1' });
  assert.equal(calls.length, 0);
}

{
  const { service, calls, logs } = makeHarness();
  await service.sendRoomIncomingCallPush({
    roomId: 'room-1',
    slug: 'host slug',
    hostUid: 'host-1',
    hostName: '',
    buyerName: '',
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].uid, 'host-1');
  assert.deepEqual(calls[0].payload, {
    data: {
      type: 'ROOM_INCOMING_CALL',
      callId: 'room_room-1',
      roomId: 'room-1',
      roomUrl:
        'https://livocal.app/room/host%20slug?t=room-1-host-token',
      guestUrl: 'https://livocal.app/join/room-1-guest-token',
      hostName: 'Livocal',
      guestName: 'Browser guest',
      timestamp: '1767312000000',
    },
    android: { priority: 'high', ttl: 45000 },
  });
  assert.equal(logs.length, 1);
  assert.match(logs[0][0], /rang host host-1 for room room-1/);

  const noSlug = makeHarness();
  await noSlug.service.sendRoomIncomingCallPush({
    roomId: 'room-2',
    hostUid: 'host-2',
    hostName: 'Host Two',
    buyerName: 'Buyer',
  });
  assert.equal(noSlug.calls[0].payload.data.roomUrl, '');
  assert.equal(noSlug.calls[0].payload.data.hostName, 'Host Two');
  assert.equal(noSlug.calls[0].payload.data.guestName, 'Buyer');
}

{
  const { service, warnings } = makeHarness({
    sendPushToUser: async () => {
      throw new Error('fcm down');
    },
  });
  await service.sendRoomIncomingCallPush({
    roomId: 'room-1',
    hostUid: 'host-1',
  });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], '[GuestRoom] host ring failed:');
  assert.equal(warnings[0][1], 'fcm down');
}

console.log('room incoming call push checks passed');
