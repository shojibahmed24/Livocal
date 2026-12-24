import assert from 'node:assert/strict';
import { registerAdminApiRoutes } from '../routes/admin_api.js';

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

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
  };
}

const app = makeApp();
let purgeCount = 3;
let healthDetail = { status: 'ok', probe: 'done' };
let healthFail = false;
registerAdminApiRoutes(app, {
  authenticateAdmin: (req, res, next) => next(),
  firestoreDb: {
    collection(name) {
      assert.ok(name);
      return {
        async add() {},
      };
    },
  },
  authService: null,
  purgeExpiredMessagesCore: async () => purgeCount,
  buildHealthDetail: async () => {
    if (healthFail) throw new Error('health failed');
    return healthDetail;
  },
  buildExport: async () => null,
  normalizeProviderId: (value) => value || 'gemini',
  resolveLedgerProviderCost: () => 0.035,
  dateValue: () => 0,
  otpDebugStatus: async () => ({ ok: true }),
});

assert.deepEqual([...app.routes.keys()].sort(), [
  'GET /api/admin/audit',
  'GET /api/admin/export/:type',
  'GET /api/admin/feedback',
  'GET /api/admin/health-detail',
  'GET /api/admin/otp/status',
  'GET /api/admin/reports',
  'GET /api/admin/users',
  'GET /api/admin/users/:uid',
  'GET /api/admin/users/:uid/phone',
  'GET /api/admin/whoami',
  'POST /api/admin/purge-expired-messages',
  'POST /api/admin/reports/:id/action',
]);

{
  const res = makeRes();
  await app.routes.get('GET /api/admin/whoami')({}, res);
  assert.deepEqual(res.body, { ok: true });
}
{
  const res = makeRes();
  await app.routes.get('GET /api/admin/health-detail')({}, res);
  assert.deepEqual(res.body, healthDetail);
  healthFail = true;
  const failRes = makeRes();
  await app.routes.get('GET /api/admin/health-detail')({}, failRes);
  assert.equal(failRes.statusCode, 503);
  assert.deepEqual(failRes.body, { error: 'health_detail_failed' });
  healthFail = false;
}
{
  const res = makeRes();
  await app.routes.get('POST /api/admin/purge-expired-messages')({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.purgedCount, 3);
  purgeCount = 0;
}
{
  const res = makeRes();
  await app.routes.get('GET /api/admin/export/:type')(
    { params: { type: 'unknown' }, query: {} },
    res
  );
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'unknown_export' });
}

console.log('admin API route checks passed');
