import assert from 'node:assert/strict';
import { createMediaCleanupJobs } from '../services/media_cleanup_jobs.js';

const deletedMedia = [];
const pushed = [];
const deletedDocs = [];

const messageDocs = [
  {
    id: 'm1',
    data: () => ({
      senderId: 'u1',
      attachment: { url: 'https://media.example/owned.jpg' },
    }),
    ref: { delete: async () => deletedDocs.push('m1') },
  },
  {
    id: 'm2',
    data: () => ({
      senderId: 'u2',
      attachment: { url: 'https://media.example/not-owned.jpg' },
    }),
    ref: {
      delete: async () => {
        deletedDocs.push('m2');
      },
    },
  },
  {
    id: 'm3',
    data: () => ({ senderId: 'u1' }),
    ref: {
      delete: async () => {
        deletedDocs.push('m3');
      },
    },
  },
];

const chatDocs = [
  {
    id: 'recipient-1',
    ref: {
      collection(name) {
        assert.equal(name, 'messages');
        return {
          where(field, op, value) {
            assert.equal(field, 'expiresAt');
            assert.equal(op, '<=');
            assert.equal(typeof value.toMillis, 'function');
            return {
              limit(count) {
                assert.equal(count, 100);
                return {
                  get: async () => ({ empty: false, docs: messageDocs }),
                };
              },
            };
          },
        };
      },
    },
  },
];

const statusDocs = [
  {
    id: 's1',
    data: () => ({
      userId: 'u1',
      mediaUrl: 'https://media.example/status-owned.jpg',
    }),
    ref: { delete: async () => deletedDocs.push('s1') },
  },
  {
    id: 's2',
    data: () => ({
      userId: 'u2',
      mediaUrl: 'https://media.example/status-not-owned.jpg',
    }),
    ref: { delete: async () => deletedDocs.push('s2') },
  },
  {
    id: 's3',
    data: () => ({ userId: 'u3', mediaUrl: 'https://media.example/fail.jpg' }),
    ref: {
      delete: async () => {
        throw new Error('status delete failed');
      },
    },
  },
];

let capturedStatusCutoff = 0;
const fakeFirestore = {
  collection(name) {
    if (name === 'chats') {
      return {
        limit(count) {
          assert.equal(count, 100);
          return {
            startAfter() {
              throw new Error('single short page should not paginate');
            },
            get: async () => ({ empty: false, docs: chatDocs }),
          };
        },
      };
    }
    if (name === 'statuses') {
      return {
        where(field, op, value) {
          assert.equal(field, 'timestamp');
          assert.equal(op, '<');
          capturedStatusCutoff = value.toMillis();
          return {
            limit(count) {
              assert.equal(count, 200);
              return {
                get: async () => ({ docs: statusDocs }),
              };
            },
          };
        },
      };
    }
    throw new Error(`unexpected collection: ${name}`);
  },
};

const jobs = createMediaCleanupJobs({
  getFirestore: () => fakeFirestore,
  isMediaOwnedByUid: async ({ uid, url }) => {
    if (url.includes('not-owned') || uid === 'u3') return false;
    return true;
  },
  deleteMediaUrl: async (url) => {
    deletedMedia.push(url);
  },
  sendPushToUser: async (uid, payload) => {
    pushed.push({ uid, payload });
  },
});

assert.equal(await jobs.purgeExpiredMessagesCore(), 3);
assert.deepEqual(deletedDocs, ['m1', 'm2', 'm3']);
assert.deepEqual(deletedMedia, ['https://media.example/owned.jpg']);
assert.equal(pushed.length, 1);
assert.equal(pushed[0].uid, 'recipient-1');
assert.equal(pushed[0].payload.data.type, 'PURGE_EXPIRED');
assert.equal(pushed[0].payload.data.messageId, 'm1');
assert.deepEqual(JSON.parse(pushed[0].payload.data.messageIds), [
  'm1',
  'm2',
  'm3',
]);
assert.equal(pushed[0].payload.android.priority, 'high');

capturedStatusCutoff = 0;
assert.equal(await jobs.purgeExpiredStatusesCore(), 2);
assert.deepEqual(deletedDocs.slice(3), ['s1', 's2']);
assert.deepEqual(deletedMedia, [
  'https://media.example/owned.jpg',
  'https://media.example/status-owned.jpg',
]);
assert.ok(
  Math.abs(capturedStatusCutoff - (Date.now() - 24 * 60 * 60 * 1000)) < 5000,
  'status cutoff uses a 24-hour Firestore timestamp'
);

const noDbJobs = createMediaCleanupJobs({
  getFirestore: () => null,
  isMediaOwnedByUid: async () => false,
  deleteMediaUrl: async () => {},
  sendPushToUser: async () => {},
});
assert.equal(await noDbJobs.purgeExpiredMessagesCore(), 0);
assert.equal(await noDbJobs.purgeExpiredStatusesCore(), 0);

console.log('media cleanup jobs checks passed');
