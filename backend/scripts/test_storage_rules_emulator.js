import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';

const storageHostPort = (
  process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199'
).split(':');

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-livocal',
  storage: {
    host: storageHostPort[0] || '127.0.0.1',
    port: Number(storageHostPort[1] || 9199),
    rules: fs.readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8'),
  },
});

const alice = () => testEnv.authenticatedContext('alice').storage();
const bob = () => testEnv.authenticatedContext('bob').storage();
const carol = () => testEnv.authenticatedContext('carol').storage();
const anon = () => testEnv.unauthenticatedContext().storage();
const bytes = new Uint8Array([1, 2, 3, 4]);

await testEnv.clearStorage();

// 1. Avatars: owner-only signed filename, image only, authenticated read.
await assertSucceeds(
  alice().ref('avatars/alice.png').put(bytes, { contentType: 'image/png' })
);
await assertSucceeds(bob().ref('avatars/alice.png').getDownloadURL());
await assertFails(anon().ref('avatars/alice.png').getDownloadURL());
await assertFails(
  alice().ref('avatars/alice.pdf').put(bytes, { contentType: 'image/png' })
);
await assertFails(
  alice().ref('avatars/alice.png').put(bytes, {
    contentType: 'application/pdf',
  })
);
await assertFails(
  bob().ref('avatars/alice.png').put(bytes, { contentType: 'image/png' })
);

// 2. Public CV documents: PDF only, owner write/delete, public read, no list.
await assertSucceeds(
  alice().ref('documents/alice/cv.pdf').put(bytes, {
    contentType: 'application/pdf',
  })
);
await assertSucceeds(anon().ref('documents/alice/cv.pdf').getDownloadURL());
await assertFails(
  bob().ref('documents/alice/cv.pdf').put(bytes, {
    contentType: 'application/pdf',
  })
);
await assertFails(
  alice().ref('documents/alice/cv.png').put(bytes, { contentType: 'image/png' })
);
await assertFails(alice().ref('documents').listAll());

// 3. User avatars: owner prefix, authenticated get, owner delete only.
await assertSucceeds(
  alice().ref('userAvatars/alice/photo.jpg').put(bytes, {
    contentType: 'image/jpeg',
  })
);
await assertSucceeds(bob().ref('userAvatars/alice/photo.jpg').getDownloadURL());
await assertFails(anon().ref('userAvatars/alice/photo.jpg').getDownloadURL());
await assertFails(
  bob().ref('userAvatars/alice/photo.jpg').put(bytes, {
    contentType: 'image/jpeg',
  })
);
await assertFails(bob().ref('userAvatars/alice/photo.jpg').delete());
await assertSucceeds(alice().ref('userAvatars/alice/photo.jpg').delete());

// 4. Chat attachments: sender uploads, both parties read, third party denied.
await assertSucceeds(
  alice().ref('attachments/alice/bob/file.png').put(bytes, {
    contentType: 'image/png',
  })
);
await assertSucceeds(
  bob().ref('attachments/alice/bob/file.png').getDownloadURL()
);
await assertFails(
  carol().ref('attachments/alice/bob/file.png').getDownloadURL()
);
await assertFails(anon().ref('attachments/alice/bob/file.png').getDownloadURL());
await assertFails(
  bob().ref('attachments/alice/bob/file.png').put(bytes, {
    contentType: 'image/png',
  })
);
await assertFails(
  alice().ref('attachments/alice/bob/file.exe').put(bytes, {
    contentType: 'application/x-msdownload',
  })
);
await assertFails(bob().ref('attachments/alice/bob/file.png').delete());
await assertSucceeds(alice().ref('attachments/alice/bob/file.png').delete());
await assertFails(alice().ref('attachments').listAll());

// 5. Status media: owner uploads, allowedUserIds metadata gates reads.
await assertSucceeds(
  alice()
    .ref('statuses/alice/story.png')
    .put(bytes, {
      contentType: 'image/png',
      customMetadata: { allowedUserIds: 'bob' },
    })
);
await assertSucceeds(alice().ref('statuses/alice/story.png').getDownloadURL());
await assertSucceeds(bob().ref('statuses/alice/story.png').getDownloadURL());
await assertFails(carol().ref('statuses/alice/story.png').getDownloadURL());
await assertFails(anon().ref('statuses/alice/story.png').getDownloadURL());
await assertFails(
  bob().ref('statuses/alice/story.png').put(bytes, { contentType: 'image/png' })
);
await assertFails(
  alice().ref('statuses/alice/story.pdf').put(bytes, {
    contentType: 'application/pdf',
  })
);

// 6. Deprecated root paths deny new uploads.
await assertFails(
  alice().ref('attachments/legacy.png').put(bytes, { contentType: 'image/png' })
);
await assertFails(
  alice().ref('statuses/legacy.png').put(bytes, { contentType: 'image/png' })
);

await testEnv.cleanup();
console.log('Storage rules emulator checks: PASS');
