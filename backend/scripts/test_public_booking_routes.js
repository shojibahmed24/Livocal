import assert from 'node:assert/strict';
import { registerPublicBookingRoutes } from '../routes/public_booking.js';

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    locals: { cspNonce: 'booking-nonce' },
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
  };
}

function makeApp() {
  const routes = new Map();
  return {
    routes,
    get(path, ...handlers) {
      routes.set(`GET ${path}`, handlers[handlers.length - 1]);
    },
    post(path, ...handlers) {
      routes.set(`POST ${path}`, handlers[handlers.length - 1]);
    },
  };
}

const profile = {
  published: true,
  displayName: 'Alice',
  slug: 'alice',
};
const db = {
  collection(name) {
    if (name === 'profiles_slug') {
      return {
        doc(id) {
          return {
            async get() {
              return {
                exists: id === 'alice',
                data: () => ({ uid: 'u1' }),
              };
            },
          };
        },
      };
    }
    if (name === 'profiles') {
      return {
        doc(id) {
          return {
            async get() {
              return {
                exists: id === 'u1',
                data: () => ({ ...profile }),
              };
            },
          };
        },
      };
    }
    if (name === 'users') {
      return {
        doc() {
          return {
            collection(sub) {
              assert.equal(sub, 'availability');
              return { async get() { return { docs: [] }; } };
            },
          };
        },
      };
    }
    if (name === 'bookings') {
      return {
        where() {
          return { async get() { return { docs: [] }; } };
        },
      };
    }
    throw new Error(`unexpected collection ${name}`);
  },
};

const app = makeApp();
registerPublicBookingRoutes(app, {
  firestoreDb: db,
  messagingService: null,
  profilePageLimiter: (req, res, next) => next(),
  authenticateRequest: (req, res, next) => next(),
  pushLimiter: (req, res, next) => next(),
  sendPushToUser: async () => null,
  bookingLimiter: (req, res, next) => next(),
});

assert.deepEqual([...app.routes.keys()], [
  'GET /api/public/availability/:slug',
  'GET /book/:slug',
  'GET /book/:slug/:bookingId.ics',
  'POST /api/public/book/:slug',
  'POST /api/buyer/booking-status',
]);

{
  const res = makeRes();
  await app.routes.get('GET /api/public/availability/:slug')(
    { params: { slug: 'alice' } },
    res
  );
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.deepEqual(res.body, { displayName: 'Alice', days: [] });

  const missing = makeRes();
  await app.routes.get('GET /api/public/availability/:slug')(
    { params: { slug: 'no' } },
    missing
  );
  assert.equal(missing.statusCode, 404);
}

{
  const res = makeRes();
  await app.routes.get('GET /book/:slug')(
    { params: { slug: 'alice' } },
    res
  );
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.match(res.headers['Content-Security-Policy'], /nonce-booking-nonce/);
  assert.equal(typeof res.body, 'string');
  assert.ok(res.body.length > 100);
}

{
  const res = makeRes();
  await app.routes.get('POST /api/public/book/:slug')(
    { params: { slug: 'alice' }, body: {} },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: 'invalid' });

  const missing = makeRes();
  await app.routes.get('POST /api/public/book/:slug')(
    { params: { slug: 'nobody' }, body: {} },
    missing
  );
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(missing.body, { error: 'not_found' });
}

{
  const res = makeRes();
  await app.routes.get('POST /api/buyer/booking-status')(
    { headers: {}, user: { uid: 'u1' }, body: { bookingId: 'b1', status: 'bad' } },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: 'invalid' });
}

console.log('public booking route checks passed');
