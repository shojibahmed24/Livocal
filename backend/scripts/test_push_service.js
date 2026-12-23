import assert from 'node:assert/strict';
import { createPushService } from '../services/notifications/push.js';

function makeDb({ tokenDocs = {}, failRead = false, failPrune = false } = {}) {
  const calls = { reads: 0, updates: [] };
  const firestore = {
    collection(name) {
      assert.equal(name, 'fcmTokens');
      return {
        doc(uid) {
          return {
            async get() {
              calls.reads += 1;
              if (failRead) throw new Error('token read failed');
              const data = tokenDocs[uid];
              return {
                exists: data !== undefined,
                data: () => ({ ...(data || {}) }),
              };
            },
            async update(patch) {
              calls.updates.push({ uid, patch });
              if (failPrune) throw new Error('prune failed');
            },
          };
        },
      };
    },
  };
  return { firestore, calls };
}

const fieldValue = {
  arrayRemove: (...tokens) => ({ __arrayRemove: tokens }),
};

{
  const { firestore } = makeDb();
  const push = createPushService({
    getFirestore: () => null,
    getMessaging: () => null,
    fieldValue,
  });
  assert.deepEqual(await push.getFcmTokensForUser('u1'), []);
  assert.equal(await push.sendPushToUser('u1', { data: { type: 'X' } }), null);

  const errorPush = createPushService({
    getFirestore: () => makeDb({ failRead: true }).firestore,
    getMessaging: () => null,
    fieldValue,
  });
  assert.deepEqual(await errorPush.getFcmTokensForUser('u1'), []);
}

{
  const { firestore, calls } = makeDb({
    tokenDocs: {
      u1: {
        tokens: [' tok-a ', 'tok-b', 'tok-a', ''],
        token: ' legacy ',
      },
    },
  });
  const sent = [];
  const messaging = {
    async sendEachForMulticast(message) {
      sent.push(message);
      return {
        responses: [
          { success: true },
          {
            error: {
              code: 'messaging/registration-token-not-registered',
            },
          },
          { error: { code: 'messaging/invalid-registration-token' } },
        ],
      };
    },
  };
  const push = createPushService({
    getFirestore: () => firestore,
    getMessaging: () => messaging,
    fieldValue,
  });
  assert.deepEqual(await push.getFcmTokensForUser('u1'), [
    'tok-a',
    'tok-b',
    'legacy',
  ]);
  assert.deepEqual(await push.getFcmTokensForUser('missing'), []);

  const response = await push.sendPushToUser('u1', {
    token: 'ignored',
    data: { type: 'HELLO' },
    android: { priority: 'high' },
  });
  assert.ok(response.responses.length === 3);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], {
    tokens: ['tok-a', 'tok-b', 'legacy'],
    data: { type: 'HELLO' },
    android: { priority: 'high' },
  });
  assert.equal(calls.updates.length, 1);
  assert.equal(calls.updates[0].uid, 'u1');
  assert.deepEqual(calls.updates[0].patch, {
    tokens: { __arrayRemove: ['tok-b', 'legacy'] },
  });
}

{
  const { firestore, calls } = makeDb({
    tokenDocs: { u2: { tokens: ['only'] } },
    failPrune: true,
  });
  const push = createPushService({
    getFirestore: () => firestore,
    getMessaging: () => ({
      async sendEachForMulticast() {
        return {
          responses: [
            {
              error: {
                code: 'messaging/registration-token-not-registered',
              },
            },
          ],
        };
      },
    }),
    fieldValue,
  });
  const response = await push.sendPushToUser('u2', { data: { x: 1 } });
  assert.ok(response);
  assert.equal(calls.updates.length, 1);
}

{
  const { firestore } = makeDb({ tokenDocs: {} });
  let sent = false;
  const push = createPushService({
    getFirestore: () => firestore,
    getMessaging: () => ({
      async sendEachForMulticast() {
        sent = true;
        return { responses: [] };
      },
    }),
    fieldValue,
  });
  assert.equal(await push.sendPushToUser('nobody', { data: {} }), null);
  assert.equal(sent, false);
}

console.log('push service checks passed');
