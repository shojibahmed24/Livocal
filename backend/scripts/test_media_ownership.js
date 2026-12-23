import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  mediaAssetDocId,
  ownsPrivateMediaUrl,
  recordMediaAsset,
  isMediaOwnedByUid,
} from '../services/media_ownership.js';

const cloudUrl =
  'https://res.cloudinary.com/demo/image/upload/v1/livocal/chat/a.jpg';
const privateChat = 'https://livocal.app/api/files/private/chat/u1/u2/file.pdf';
const privateStatus = 'https://livocal.app/api/files/private/status/u1/file.jpg';

assert.equal(ownsPrivateMediaUrl(privateChat, 'u1'), true);
assert.equal(ownsPrivateMediaUrl(privateChat, 'u2'), false);
assert.equal(ownsPrivateMediaUrl(privateStatus, 'u1'), true);
assert.equal(ownsPrivateMediaUrl(privateStatus, 'u2'), false);
assert.equal(
  ownsPrivateMediaUrl('https://livocal.app/api/files/private/chat/../u2/x', 'u1'),
  false
);
assert.equal(
  ownsPrivateMediaUrl(
    'https://livocal.app/api/files/private/chat/u1%2F..%2Fu2/x',
    'u1'
  ),
  false
);
assert.equal(ownsPrivateMediaUrl(cloudUrl, 'u1'), false);
assert.equal(ownsPrivateMediaUrl('', 'u1'), false);

const key = mediaAssetDocId(cloudUrl);
assert.ok(key && key.length >= 32, 'cloud asset doc id derived from url');
assert.equal(mediaAssetDocId(cloudUrl), key, 'doc id is deterministic');
assert.equal(mediaAssetDocId('https://example.com/a.jpg'), null);

const docs = new Map();
const fakeFirestore = {
  collection(name) {
    return {
      doc(id) {
        return {
          async set(data) {
            docs.set(`${name}/${id}`, data);
          },
          async get() {
            const data = docs.get(`${name}/${id}`);
            return { exists: data !== undefined, data: () => data };
          },
        };
      },
    };
  },
};
assert.equal(
  await isMediaOwnedByUid({ firestore: fakeFirestore, uid: 'u1', url: cloudUrl }),
  false
);
assert.equal(
  await recordMediaAsset({
    firestore: fakeFirestore,
    uid: 'u1',
    url: cloudUrl,
    kind: 'chat',
  }),
  true
);
assert.equal(
  await isMediaOwnedByUid({ firestore: fakeFirestore, uid: 'u1', url: cloudUrl }),
  true
);
assert.equal(
  await isMediaOwnedByUid({ firestore: fakeFirestore, uid: 'u2', url: cloudUrl }),
  false
);
assert.equal(
  await isMediaOwnedByUid({
    firestore: fakeFirestore,
    uid: 'u1',
    url: privateChat,
  }),
  true
);
assert.equal(
  await isMediaOwnedByUid({
    firestore: fakeFirestore,
    uid: 'u2',
    url: privateChat,
  }),
  false
);

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.ok(
  /import \{[^}]*\} from '\.\/services\/media_ownership\.js'/.test(
    serverSource
  ) &&
    serverSource.includes('recordMediaAsset') &&
    serverSource.includes('isMediaOwnedByUid'),
  'server imports media ownership helpers'
);
const uploadRoutes = ['/api/media/image', '/api/media/file'];
for (const routePath of uploadRoutes) {
  const marker = `'${routePath}'`;
  const start = serverSource.lastIndexOf(marker);
  assert.ok(start > 0, `upload route found: ${routePath}`);
  const slice = serverSource.slice(start, start + 6000);
  assert.ok(
    slice.includes('recordMediaAsset('),
    `upload route records ownership: ${routePath}`
  );
}
assert.ok(
  !/parts\[2\]\s*===\s*uid/.test(serverSource),
  'account deletion must not sweep other users received attachments'
);
const cleanupJobsSource = fs.readFileSync(
  new URL('../services/media_cleanup_jobs.js', import.meta.url),
  'utf8'
);
const purgeMsgStart = cleanupJobsSource.indexOf('async function purgeExpiredMessagesCore()');
const purgeMsgEnd = cleanupJobsSource.indexOf('async function purgeExpiredStatusesCore()', purgeMsgStart);
assert.ok(purgeMsgStart > 0 && purgeMsgEnd > purgeMsgStart);
assert.ok(
  cleanupJobsSource
    .slice(purgeMsgStart, purgeMsgEnd)
    .includes('isMediaOwnedByUid('),
  'expired message purge checks media ownership'
);
const purgeStatusStart = cleanupJobsSource.indexOf('async function purgeExpiredStatusesCore()');
const purgeStatusEnd = cleanupJobsSource.indexOf('return {\n    purgeExpiredMessagesCore,', purgeStatusStart);
assert.ok(purgeStatusStart > 0 && purgeStatusEnd > purgeStatusStart);
assert.ok(
  cleanupJobsSource
    .slice(purgeStatusStart, purgeStatusEnd)
    .includes('isMediaOwnedByUid('),
  'expired status purge checks media ownership'
);
assert.ok(
  serverSource.includes('createMediaCleanupJobs({') &&
    serverSource.includes('getFirestore: () => firestoreDb'),
  'server wires media cleanup jobs to Firestore'
);
assert.ok(
  serverSource.includes('filterOwnedMediaUrls'),
  'account deletion filters media URLs by owned registry'
);

console.log('media ownership checks passed');
