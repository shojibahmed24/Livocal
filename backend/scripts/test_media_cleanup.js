import assert from 'node:assert/strict';

import {
  deleteCloudinaryUrls,
  deleteMediaUrl,
  deleteSupabaseObjects,
  deleteSupabasePrefix,
  listSupabaseObjects,
  parseCloudinaryUrl,
  privateFilePathFromUrl,
} from '../services/media_cleanup.js';

// --- URL parsing -----------------------------------------------------------
assert.deepEqual(
  parseCloudinaryUrl(
    'https://res.cloudinary.com/demo/image/upload/v1712345678/livocal/status/a1.jpg'
  ),
  { type: 'image', publicId: 'livocal/status/a1' }
);
assert.deepEqual(
  parseCloudinaryUrl(
    'https://res.cloudinary.com/demo/raw/upload/v1712345678/livocal/cases/spec.pdf'
  ),
  { type: 'raw', publicId: 'livocal/cases/spec.pdf' }
);
assert.equal(parseCloudinaryUrl('https://example.com/image.jpg'), null);
assert.equal(parseCloudinaryUrl(''), null);

assert.equal(
  privateFilePathFromUrl(
    'https://livocal.app/api/files/private/chat/u1/u2/photo.jpg?token=1'
  ),
  'chat/u1/u2/photo.jpg'
);
assert.equal(privateFilePathFromUrl('https://livocal.app/image.jpg'), null);
assert.equal(
  privateFilePathFromUrl('https://livocal.app/api/files/private/chat/../x'),
  null
);

// --- Cloudinary deletion ----------------------------------------------------
const calls = [];
const fakeFetch = async (url, opts = {}) => {
  calls.push({ url: String(url), opts });
  return {
    ok: true,
    status: 200,
    json: async () => ({}),
    text: async () => '',
  };
};

const cloudDeleted = await deleteCloudinaryUrls(
  [
    'https://res.cloudinary.com/demo/image/upload/v1/livocal/status/a.jpg',
    'https://res.cloudinary.com/demo/image/upload/v1/livocal/status/b.png',
    'https://res.cloudinary.com/demo/raw/upload/v1/livocal/cases/spec.pdf',
  ],
  {
    cloudName: 'demo',
    apiKey: 'key',
    apiSecret: 'secret',
    fetchImpl: fakeFetch,
  }
);
assert.equal(cloudDeleted, 3);
assert.equal(calls.length, 2);
const imageCall = calls.find((c) => c.url.includes('/resources/image/upload'));
const decodedImageUrl = decodeURIComponent(imageCall.url);
assert.ok(
  decodedImageUrl.includes('public_ids[]=livocal/status/a') &&
    decodedImageUrl.includes('public_ids[]=livocal/status/b')
);
assert.equal(imageCall.opts.method, 'DELETE');
assert.ok(imageCall.opts.headers.Authorization.startsWith('Basic '));

// --- Supabase recursive listing + deletion ---------------------------------
const supabaseCalls = [];
const supabaseFetch = async (url, opts = {}) => {
  supabaseCalls.push({ url: String(url), opts });
  if (opts.method === 'POST') {
    const body = JSON.parse(opts.body);
    if (body.prefix === 'chat/u1/') {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { name: 'u2', id: null },
          { name: 'note.txt', id: 'id-1' },
        ],
        text: async () => '',
      };
    }
    if (body.prefix === 'chat/u1/u2/') {
      return {
        ok: true,
        status: 200,
        json: async () => [{ name: 'photo.jpg', id: 'id-2' }],
        text: async () => '',
      };
    }
    return { ok: true, status: 200, json: async () => [], text: async () => '' };
  }
  return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
};

const options = {
  baseUrl: 'https://supabase.test',
  serviceKey: 'service-key',
  bucket: 'chat-files',
  fetchImpl: supabaseFetch,
};
const listed = await listSupabaseObjects('chat/u1', options);
assert.deepEqual(listed.sort(), [
  'chat/u1/note.txt',
  'chat/u1/u2/photo.jpg',
]);

const deleted = await deleteSupabasePrefix('chat/u1', options);
assert.equal(deleted, 2);
const deleteCall = supabaseCalls.find((c) => c.opts.method === 'DELETE');
assert.ok(deleteCall.url.endsWith('/storage/v1/object/chat-files'));
assert.deepEqual(JSON.parse(deleteCall.opts.body).prefixes.sort(), [
  'chat/u1/note.txt',
  'chat/u1/u2/photo.jpg',
]);

// deleteMediaUrl dispatches by URL shape.
const dispatchFetch = async (url) => {
  calls.push({ url: String(url), opts: {} });
  return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
};
await deleteMediaUrl(
  'https://livocal.app/api/files/private/chat/u1/u2/photo.jpg',
  {
    baseUrl: 'https://supabase.test',
    serviceKey: 'service-key',
    bucket: 'chat-files',
    fetchImpl: dispatchFetch,
  }
);
assert.ok(calls.some((c) => c.url.includes('/storage/v1/object/chat-files')));

console.log('OK: Cloudinary + Supabase media cleanup helpers pass.');
