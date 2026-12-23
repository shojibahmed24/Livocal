import assert from 'node:assert/strict';
import { createOwnedMediaFilter } from '../services/media/owned_filter.js';

const db = { name: 'db' };
const checks = [];
const { filterOwnedMediaUrls } = createOwnedMediaFilter({
  getFirestore: () => db,
  isMediaOwnedByUid: async ({ firestore, uid, url }) => {
    checks.push([firestore, uid, url]);
    return url.includes('owned');
  },
});
assert.deepEqual(
  await filterOwnedMediaUrls('u1', [
    'https://cdn/owned-1.jpg',
    'https://cdn/other.jpg',
    'https://cdn/owned-2.jpg',
  ]),
  ['https://cdn/owned-1.jpg', 'https://cdn/owned-2.jpg']
);
assert.deepEqual(checks, [
  [db, 'u1', 'https://cdn/owned-1.jpg'],
  [db, 'u1', 'https://cdn/other.jpg'],
  [db, 'u1', 'https://cdn/owned-2.jpg'],
]);
assert.deepEqual(await filterOwnedMediaUrls('u1', []), []);

console.log('owned media filter checks passed');
