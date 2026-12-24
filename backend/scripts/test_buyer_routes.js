import assert from 'node:assert/strict';
import { registerBuyerRoutes } from '../routes/buyer.js';

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(body) {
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
    setHeader(name, value) {
      this.headers[name] = value;
    },
    append(name, value) {
      this.headers[name] = this.headers[name]
        ? [].concat(this.headers[name], value)
        : [value];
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

const calls = { claim: 0 };
const renders = [];
const app = makeApp();
registerBuyerRoutes(app, {
  buyerPortalEnabled: true,
  firestoreDb: {
    collection(name) {
      if (name === 'bookings') {
        return {
          doc(id) {
            return {
              async get() {
                if (id === 'b1') {
                  return {
                    id,
                    exists: true,
                    data: () => ({
                      buyerUid: 'other',
                      hostUid: 'h1',
                      status: 'confirmed',
                    }),
                  };
                }
                return { exists: false, data: () => ({}) };
              },
            };
          },
        };
      }
      throw new Error(`unexpected collection ${name}`);
    },
  },
  authService: null,
  messagingService: null,
  sendBuyerLoginPage: (req, res, opts) => {
    renders.push(['login', opts]);
    res.status(opts.status || 200).send('login-page');
  },
  buyerPortalAvailable: (res) => {
    res.status(200);
    return true;
  },
  requireBuyerPage: (req, res, next) => next(),
  buyerLoginSendLimiter: (req, res, next) => next(),
  buyerLoginVerifyLimiter: (req, res, next) => next(),
  buyerWriteLimiter: (req, res, next) => next(),
  buyerSupportLimiter: (req, res, next) => next(),
  buyerRescheduleLimiter: (req, res, next) => next(),
  hydrateBookings: async (rows) => rows.map((row) => ({ ...row, hydrated: true })),
  listBuyerBookings: async () => [{ id: 'b1' }],
  claimBuyerBookings: async () => {
    calls.claim += 1;
    return 0;
  },
  listSavedFreelancers: async () => [{ id: 'h1' }],
  listBuyerReceipts: async () => [{ id: 'r1' }],
  listSupportThreads: async () => [{ id: 't1' }],
  supportThreadMessages: async () => [{ id: 'm1' }],
  sendPushToUser: async () => null,
});

assert.equal(app.routes.size, 23);

{
  const res = makeRes();
  await app.routes.get('GET /buyer/login')(
    { headers: {}, query: {} },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body, 'login-page');
  assert.equal(renders[0][1].step, 'phone');
}

{
  const res = makeRes();
  await app.routes.get('GET /buyer')(
    { headers: {}, buyerProfile: { uid: 'u1' }, buyerLang: 'en' },
    res
  );
  assert.equal(calls.claim, 1);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(typeof res.body, 'string');
  assert.ok(res.body.length > 100);
}

{
  const res = makeRes();
  await app.routes.get('GET /buyer/bookings/:id')(
    { params: { id: 'b1' }, buyerProfile: { uid: 'u1' } },
    res
  );
  assert.equal(res.statusCode, 404);
  assert.equal(res.body, 'Not found');

  const missing = makeRes();
  await app.routes.get('GET /buyer/bookings/:id')(
    { params: { id: 'missing' }, buyerProfile: { uid: 'u1' } },
    missing
  );
  assert.equal(missing.statusCode, 404);
}

{
  const res = makeRes();
  await app.routes.get('GET /buyer/profile')(
    { headers: {}, buyerProfile: { uid: 'u1' }, buyerLang: 'bn' },
    res
  );
  assert.equal(typeof res.body, 'string');
  assert.ok(res.body.length > 100);
}

console.log('buyer route checks passed');
