import assert from 'node:assert/strict';
import { registerPublicProfileRoutes } from '../routes/public_profile.js';

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    locals: { cspNonce: 'test-nonce' },
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    send(body) {
      this.body = body;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    type() {
      return this;
    },
    redirect(code, location) {
      this.redirected = [code, location];
      return this;
    },
  };
}

function makeApp() {
  const routes = new Map();
  return {
    routes,
    get(path, ...handlers) {
      routes.set(`GET ${path}`, handlers[handlers.length - 1]);
    },
  };
}

const docs = {
  'profiles_slug/alice': { uid: 'u1' },
  'profiles/u1': {
    published: true,
    verified: true,
    displayName: 'Alice',
    slug: 'alice',
    avatarUrl: 'avatar.jpg',
  },
};
const db = {
  collection(name) {
    return {
      doc(id) {
        return {
          async get() {
            const data = docs[`${name}/${id}`];
            return {
              id,
              exists: data !== undefined,
              data: () => ({ ...(data || {}) }),
            };
          },
          async set() {},
        };
      },
      where() {
        return {
          limit() {
            return {
              async get() {
                return { docs: [] };
              },
            };
          },
        };
      },
    };
  },
  batch() {
    return { set() {}, async commit() {} };
  },
};

const app = makeApp();
registerPublicProfileRoutes(app, {
  firestoreDb: db,
  profilePageLimiter: (req, res, next) => next(),
  authenticateRequest: (req, res, next) => next(),
  publicOrigin: () => 'https://livocal.app',
  PUBLIC_ASSET_VERSION: 'v1',
});

assert.deepEqual([...app.routes.keys()], [
  'GET /api/public/profile/:slug',
  'GET /cv/:slug',
  'GET /api/public/uid/:slug',
  'GET /m/:slug',
  'GET /add/:contact',
  'GET /p/:slug',
  'GET /u/:slug',
]);

{
  const res = makeRes();
  await app.routes.get('GET /api/public/profile/:slug')(
    { params: { slug: 'alice' } },
    res
  );
  assert.equal(res.headers['Cache-Control'], 'public, max-age=60');
  assert.equal(res.body.slug, 'alice');
  assert.equal(res.body.displayName, 'Alice');
  assert.equal(res.body.verified, true);
}

{
  const res = makeRes();
  await app.routes.get('GET /cv/:slug')({ params: { slug: 'alice' } }, res);
  assert.equal(res.headers['Cache-Control'], 'public, max-age=60');
  assert.match(res.headers['Content-Security-Policy'], /default-src 'self'/);
  assert.match(res.body, /Alice/);

  const missing = makeRes();
  await app.routes.get('GET /cv/:slug')(
    { params: { slug: 'nobody' } },
    missing
  );
  assert.equal(missing.statusCode, 404);
}

{
  const res = makeRes();
  await app.routes.get('GET /api/public/uid/:slug')(
    { params: { slug: 'alice' } },
    res
  );
  assert.deepEqual(res.body, {
    uid: 'u1',
    displayName: 'Alice',
    avatarUrl: 'avatar.jpg',
  });
}

{
  const res = makeRes();
  await app.routes.get('GET /m/:slug')({ params: { slug: 'alice' } }, res);
  assert.match(res.headers['Content-Security-Policy'], /nonce-test-nonce/);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.match(res.body, /Open in Livocal/);
}

{
  const add = makeRes();
  app.routes.get('GET /add/:contact')(
    { params: { contact: '+880 1712-345678' } },
    add
  );
  assert.equal(add.headers['Cache-Control'], 'public, max-age=300');
  assert.match(add.body, /livocal:\/\/chat\?phone=8801712345678/);

  const bad = makeRes();
  app.routes.get('GET /add/:contact')({ params: { contact: '123' } }, bad);
  assert.equal(bad.statusCode, 404);

  const legacy = makeRes();
  app.routes.get('GET /p/:slug')(
    { params: { slug: 'alice smith' } },
    legacy
  );
  assert.deepEqual(legacy.redirected, [301, '/u/alice%20smith']);
}

console.log('public profile route checks passed');
