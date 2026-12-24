import assert from 'node:assert/strict';
import { registerAdminUiRoutes } from '../routes/admin_ui.js';
import { ADMIN_LOGIN_WINDOW_MS } from '../services/admin/login_guard.js';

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
    body: undefined,
    headers: {},
    redirects: [],
    ended: false,
    contentType: '',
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
    end() {
      this.ended = true;
      return this;
    },
    type(value) {
      this.contentType = value;
      return this;
    },
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    redirect(...args) {
      this.redirects.push(args);
      return this;
    },
  };
}

function createFakeFirestore() {
  const collections = new Map();
  const writes = [];
  let autoId = 0;
  let failAdminSecurityWrite = false;

  const col = (path) => {
    if (!collections.has(path)) collections.set(path, new Map());
    return collections.get(path);
  };

  const docRef = (path, id) => ({
    _path: path,
    _id: String(id),
    id: String(id),
    async get() {
      const data = col(path).get(String(id));
      return {
        id: String(id),
        exists: data !== undefined,
        data: () => data,
        ref: docRef(path, id),
      };
    },
    async set(data, opts) {
      if (path === 'admin_security' && failAdminSecurityWrite) {
        throw new Error('write failed');
      }
      const store = col(path);
      const idStr = String(id);
      const next =
        opts?.merge && store.has(idStr)
          ? { ...store.get(idStr), ...data }
          : { ...data };
      store.set(idStr, next);
      writes.push({ path, id: idStr, data: next });
    },
    collection(sub) {
      return collectionRef(`${path}/${String(id)}/${sub}`);
    },
  });

  const collectionRef = (path) => ({
    path,
    limit() {
      return this;
    },
    orderBy() {
      return this;
    },
    where() {
      return this;
    },
    async get() {
      return {
        docs: [...col(path).entries()].map(([id, data]) => ({
          id,
          data: () => data,
        })),
      };
    },
    doc(id) {
      return docRef(path, id);
    },
    async add(data) {
      autoId += 1;
      const id = `auto_${autoId}`;
      col(path).set(id, { ...data });
      writes.push({ path, id, data });
      return { id };
    },
  });

  const firestore = {
    collection(name) {
      return collectionRef(name);
    },
    async runTransaction(fn) {
      return fn({
        get: async (ref) => ref.get(),
        update: (ref, data) => {
          const store = col(ref._path);
          const next = { ...(store.get(ref._id) || {}), ...data };
          store.set(ref._id, next);
          writes.push({ path: ref._path, id: ref._id, data: next });
        },
      });
    },
  };

  return {
    firestore,
    col,
    writes,
    setFailAdminSecurityWrite(value) {
      failAdminSecurityWrite = value;
    },
  };
}

delete process.env.ADMIN_SECRET;

const fake = createFakeFirestore();
fake.col('feedback').set('f1', {
  message: '=SUM(A1)',
  phoneNumber: '01712345678',
  status: 'open',
  userId: 'u1',
  platform: 'android',
  appVersion: '1.0',
  createdAt: '2026-01-01T00:00:00.000Z',
});
fake.col('feedback').set('f2', {
  message: 'resolved note',
  status: 'resolved',
  createdAt: '2026-01-01T00:00:00.000Z',
});
fake.col('support_threads').set('t1', {
  subject: 'Help me',
  status: 'open',
  lastMessageAt: '2026-01-02T00:00:00.000Z',
});
fake.col('reports').set('r1', {
  status: 'pending_review',
  timestamp: '2026-01-01T00:00:00.000Z',
  reason: 'spam',
});

const app = makeApp();
let session = null;
let blocked = false;
let adminCsrfOk = true;
let failures = 0;
let clears = 0;
let cookiesSet = 0;
let cookiesCleared = 0;
const logs = [];
const loginPages = [];
const securityPages = [];

registerAdminUiRoutes(app, {
  firestoreDb: fake.firestore,
  ADMIN_TOTP_ENABLED: true,
  ADMIN_TOTP_SECRET: 'TOTP_SECRET',
  currentAdminSession: () => session,
  logAdminAuthEvent: (...args) => logs.push(args),
  loginCsrf: () => 'csrf',
  requireAdminCsrf: (req, res) => {
    if (!adminCsrfOk) {
      res.status(403).send('bad csrf');
      return false;
    }
    return true;
  },
  verifyCsrf: (req, submitted) => submitted === 'csrf',
  adminLoginBlocked: () => blocked,
  clearAdminLoginFailures: () => {
    clears += 1;
  },
  recordAdminLoginFailure: () => {
    failures += 1;
  },
  setAdminSessionCookie: () => {
    cookiesSet += 1;
  },
  clearAdminSessionCookie: () => {
    cookiesCleared += 1;
  },
  createAdminSession: (kind) => `session:${kind}`,
  safeCompareSecrets: (a, b) => a === b,
  verifyTotpCode: (secret, code) => secret === 'TOTP_SECRET' && code === '654321',
  sendAdminLoginPage: (req, res, opts = {}) => {
    loginPages.push(opts);
    res.status(opts.status || 200).send('login-page');
  },
  sendAdminSecurityPage: (req, res, opts = {}) => {
    securityPages.push(opts);
    res.status(opts.status || 200).send('security-page');
  },
});

assert.deepEqual([...app.routes.keys()].sort(), [
  'GET /admin/login',
  'GET /admin/security',
  'GET /admin/support',
  'GET /admin/support/feedback.csv',
  'POST /admin/feedback/:id/resolve',
  'POST /admin/login',
  'POST /admin/logout',
  'POST /admin/reports/:id/action',
  'POST /admin/security/recovery',
  'POST /admin/support/:id/reply',
  'POST /admin/support/:id/resolve',
]);

// Missing ADMIN_SECRET hides the admin login/security pages.
{
  const res = makeRes();
  app.routes.get('GET /admin/login')({}, res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.ended, true);

  const securityRes = makeRes();
  app.routes.get('GET /admin/security')({ query: {} }, securityRes);
  assert.equal(securityRes.statusCode, 404);
  assert.equal(securityRes.ended, true);
}

process.env.ADMIN_SECRET = 'test-admin-secret';

// Logged-in admin is redirected to the dashboard.
{
  session = { uid: 'admin' };
  const res = makeRes();
  app.routes.get('GET /admin/login')({}, res);
  assert.deepEqual(res.redirects[0], ['/admin']);
  session = null;
}

// Login rate limit returns Retry-After and 429 page.
{
  blocked = true;
  const res = makeRes();
  app.routes.get('GET /admin/login')({}, res);
  assert.equal(res.headers['retry-after'], String(ADMIN_LOGIN_WINDOW_MS / 1000));
  assert.equal(loginPages.at(-1).status, 429);
  blocked = false;
}

// Login CSRF, bad password, bad TOTP and valid TOTP.
{
  let res = makeRes();
  await app.routes.get('POST /admin/login')({
    body: { csrf: 'bad', password: 'test-admin-secret' },
    headers: {},
  }, res);
  assert.equal(loginPages.at(-1).status, 400);
  assert.equal(failures, 0);

  res = makeRes();
  await app.routes.get('POST /admin/login')({
    body: { csrf: 'csrf', password: 'wrong' },
    headers: {},
  }, res);
  assert.equal(loginPages.at(-1).status, 401);
  assert.equal(failures, 1);
  assert.deepEqual(logs.at(-1).slice(1), ['login', 'bad_password']);

  res = makeRes();
  await app.routes.get('POST /admin/login')({
    body: { csrf: 'csrf', password: 'test-admin-secret', code: '000000' },
    headers: {},
  }, res);
  assert.equal(loginPages.at(-1).status, 401);
  assert.equal(failures, 2);
  assert.deepEqual(logs.at(-1).slice(1), ['login', 'bad_totp']);

  res = makeRes();
  await app.routes.get('POST /admin/login')({
    body: { csrf: 'csrf', password: 'test-admin-secret', code: '654321' },
    headers: {},
  }, res);
  assert.equal(cookiesSet, 1);
  assert.equal(clears, 1);
  assert.deepEqual(res.redirects[0], [303, '/admin']);
  assert.deepEqual(logs.at(-1).slice(1), ['login', 'success']);
}

// Recovery-code generation and single-use login.
let generatedCodes = [];
{
  session = { uid: 'admin' };
  const res = makeRes();
  await app.routes.get('POST /admin/security/recovery')({
    body: { csrf: 'csrf' },
    headers: {},
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(securityPages.at(-1).message, 'New recovery codes generated. Save them now.');
  generatedCodes = securityPages.at(-1).newCodes;
  assert.equal(generatedCodes.length, 10);
  assert.equal(fake.col('admin_security').get('recovery').hashes.length, 10);
  assert.deepEqual(logs.at(-1).slice(1), ['recovery_codes', 'generated']);

  const loginRes = makeRes();
  await app.routes.get('POST /admin/login')({
    body: { csrf: 'csrf', password: 'test-admin-secret', code: generatedCodes[0] },
    headers: {},
  }, loginRes);
  assert.deepEqual(loginRes.redirects[0], [303, '/admin/security?recovery_used=1']);
  assert.deepEqual(logs.at(-1).slice(1), ['login', 'recovery_code']);
  assert.equal(fake.col('admin_security').get('recovery').hashes.length, 9);

  fake.setFailAdminSecurityWrite(true);
  const originalError = console.error;
  console.error = () => {};
  try {
    const failRes = makeRes();
    await app.routes.get('POST /admin/security/recovery')({
      body: { csrf: 'csrf' },
      headers: {},
    }, failRes);
    assert.equal(securityPages.at(-1).status, 500);
  } finally {
    console.error = originalError;
    fake.setFailAdminSecurityWrite(false);
  }
  session = null;
}

// Recovery route guards.
{
  const res = makeRes();
  await app.routes.get('POST /admin/security/recovery')({
    body: { csrf: 'csrf' },
    headers: {},
  }, res);
  assert.deepEqual(res.redirects[0], ['/admin/login']);

  session = { uid: 'admin' };
  const badRes = makeRes();
  await app.routes.get('POST /admin/security/recovery')({
    body: { csrf: 'bad' },
    headers: {},
  }, badRes);
  assert.equal(securityPages.at(-1).status, 400);
  session = null;
}

// Security page recovery message.
{
  const res = makeRes();
  await app.routes.get('GET /admin/security')({
    query: { recovery_used: '1' },
    headers: {},
  }, res);
  assert.equal(
    securityPages.at(-1).message,
    'Recovery code used. Generate a fresh set now.'
  );
}

// Logout requires CSRF when a session exists and supports HTML/JSON responses.
{
  session = { uid: 'admin' };
  adminCsrfOk = false;
  const blockedRes = makeRes();
  await app.routes.get('POST /admin/logout')({ headers: {} }, blockedRes);
  assert.equal(blockedRes.statusCode, 403);
  assert.equal(cookiesCleared, 0);

  adminCsrfOk = true;
  const htmlRes = makeRes();
  await app.routes.get('POST /admin/logout')({
    headers: { accept: 'text/html' },
  }, htmlRes);
  assert.equal(cookiesCleared, 1);
  assert.deepEqual(htmlRes.redirects[0], [303, '/admin/login']);

  session = null;
  const jsonRes = makeRes();
  await app.routes.get('POST /admin/logout')({ headers: {} }, jsonRes);
  assert.equal(cookiesCleared, 2);
  assert.deepEqual(jsonRes.body, { ok: true });
}

// Feedback CSV export escapes formulas and filters status.
{
  session = { uid: 'admin' };
  const res = makeRes();
  await app.routes.get('GET /admin/support/feedback.csv')({
    query: { status: 'open' },
    headers: {},
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'text/csv; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.match(res.headers['content-disposition'], /^attachment; filename="livocal-feedback-\d{4}-\d{2}-\d{2}\.csv"$/);
  assert.ok(res.body.startsWith('\uFEFF'));
  assert.ok(res.body.includes('\'=SUM(A1)'));
  assert.ok(!res.body.includes('resolved note'));

  const redirectRes = makeRes();
  session = null;
  await app.routes.get('GET /admin/support/feedback.csv')({
    query: {},
    headers: {},
  }, redirectRes);
  assert.deepEqual(redirectRes.redirects[0], ['/admin/login']);
  session = { uid: 'admin' };
}

// Support inbox list and reply/resolve mutations.
{
  const res = makeRes();
  await app.routes.get('GET /admin/support')({
    query: {},
    headers: {},
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.contentType, 'html');
  assert.ok(String(res.body).includes('Help me'));

  const replyRes = makeRes();
  await app.routes.get('POST /admin/support/:id/reply')({
    params: { id: 't1' },
    body: { csrf: 'csrf', message: 'Hi buyer' },
    headers: {},
  }, replyRes);
  assert.deepEqual(replyRes.redirects[0], [303, '/admin/support?thread=t1']);
  assert.equal(fake.col('support_threads').get('t1').status, 'waiting_buyer');
  const messages = [...fake.col('support_threads/t1/messages').values()];
  assert.equal(messages.length, 1);
  assert.equal(messages[0].body, 'Hi buyer');
  assert.deepEqual(logs.at(-1).slice(1), ['support_reply', 'success']);

  const badReplyRes = makeRes();
  await app.routes.get('POST /admin/support/:id/reply')({
    params: { id: 't1' },
    body: { csrf: 'csrf', message: '   ' },
    headers: {},
  }, badReplyRes);
  assert.equal(badReplyRes.statusCode, 400);

  const resolveRes = makeRes();
  await app.routes.get('POST /admin/support/:id/resolve')({
    params: { id: 't1' },
    body: { csrf: 'csrf' },
    headers: {},
  }, resolveRes);
  assert.deepEqual(resolveRes.redirects[0], [303, '/admin/support?thread=t1']);
  assert.equal(fake.col('support_threads').get('t1').status, 'resolved');
  assert.deepEqual(logs.at(-1).slice(1), ['support_resolve', 'success']);
}

// Feedback resolve and report action validation.
{
  const feedbackRes = makeRes();
  await app.routes.get('POST /admin/feedback/:id/resolve')({
    params: { id: 'f1' },
    body: { csrf: 'csrf' },
    headers: {},
  }, feedbackRes);
  assert.deepEqual(feedbackRes.redirects[0], [303, '/admin/support']);
  assert.equal(fake.col('feedback').get('f1').status, 'resolved');

  const invalidRes = makeRes();
  await app.routes.get('POST /admin/reports/:id/action')({
    params: { id: 'r1' },
    body: { csrf: 'csrf', action: 'nonsense' },
    headers: {},
  }, invalidRes);
  assert.equal(invalidRes.statusCode, 400);

  const actionRes = makeRes();
  await app.routes.get('POST /admin/reports/:id/action')({
    params: { id: 'r1' },
    body: { csrf: 'csrf', action: 'reviewed' },
    headers: {},
  }, actionRes);
  assert.deepEqual(actionRes.redirects[0], [303, '/admin/support#reports']);
  assert.equal(fake.col('reports').get('r1').status, 'reviewed');
  assert.deepEqual(logs.at(-1).slice(1), ['report_reviewed', 'success']);
}

delete process.env.ADMIN_SECRET;

console.log('admin UI route checks passed');
