import assert from 'node:assert/strict';
import { createAdminUiAuth } from '../services/admin/ui_auth.js';

function makeRes() {
  return {
    headers: {},
    statusCode: 200,
    typeValue: null,
    body: null,
    ended: false,
    nextRedirect: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    type(type) {
      this.typeValue = type;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    redirect(...args) {
      this.redirectArgs = args;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
}

function makeHarness(overrides = {}) {
  const calls = {
    logins: 0,
    blocked: 0,
    recorded: 0,
    cleared: 0,
    cookies: 0,
    next: 0,
  };
  const loginOptions = [];
  const securityOptions = [];
  const db = { name: 'db' };
  const deps = {
    getAdminSecret: () => 'admin-secret',
    totpEnabled: false,
    totpSecret: 'TOTPSECRET',
    totpIssuer: 'Livocal',
    totpAccount: 'admin',
    currentAdminSession: (req) => req.session || null,
    loginCsrf: () => {
      calls.logins += 1;
      return 'csrf-token';
    },
    adminLoginBlocked: () => {
      calls.blocked += 1;
      return false;
    },
    clearAdminLoginFailures: () => {
      calls.cleared += 1;
    },
    recordAdminLoginFailure: () => {
      calls.recorded += 1;
    },
    setAdminSessionCookie: (req, res, token) => {
      calls.cookies += 1;
      res.setHeader('Set-Cookie', `session=${token}`);
    },
    createAdminSession: () => 'new-session',
    safeCompareSecrets: (a, b) => a === b,
    buildOtpAuthUri: (opts) => `otpauth://${opts.secret}/${opts.account}`,
    QRCode: {
      async toDataURL(uri, opts) {
        return `data:image/png;${uri};${opts.width}`;
      },
    },
    recoveryStatus: async (firestore) => ({ firestore: firestore.name }),
    getFirestore: () => db,
    renderAdminLogin: (opts) => {
      loginOptions.push(opts);
      return 'login-page';
    },
    renderAdminSecurity: (opts) => {
      securityOptions.push(opts);
      return 'security-page';
    },
    logger: { warn() {} },
    ...overrides,
  };
  const auth = createAdminUiAuth(deps);
  return { auth, calls, loginOptions, securityOptions, deps };
}

{
  const { auth, calls, loginOptions } = makeHarness();
  const res = makeRes();
  const result = auth.sendAdminLoginPage({}, res, {
    status: 401,
    error: 'bad',
  });
  assert.equal(result, res);
  assert.equal(calls.logins, 1);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.statusCode, 401);
  assert.equal(res.typeValue, 'html');
  assert.equal(res.body, 'login-page');
  assert.deepEqual(loginOptions[0], {
    csrfToken: 'csrf-token',
    totpEnabled: false,
    error: 'bad',
  });
}

{
  const { auth, deps, securityOptions } = makeHarness();
  const noSessionRes = makeRes();
  await auth.sendAdminSecurityPage({}, noSessionRes);
  assert.deepEqual(noSessionRes.redirectArgs, ['/admin/login']);

  const res = makeRes();
  await auth.sendAdminSecurityPage(
    { session: { uid: 'admin' } },
    res,
    { message: 'hello', newCodes: ['A'], status: 201 }
  );
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.statusCode, 201);
  assert.equal(res.body, 'security-page');
  assert.deepEqual(securityOptions[0], {
    csrfToken: 'csrf-token',
    totpEnabled: false,
    qrDataUrl: '',
    otpauthUri: '',
    recovery: { firestore: 'db' },
    newCodes: ['A'],
    message: 'hello',
  });

  const warnings = [];
  const totpHarness = makeHarness({
    totpEnabled: true,
    logger: { warn: (...args) => warnings.push(args) },
    QRCode: {
      async toDataURL() {
        throw new Error('qr failed');
      },
    },
  });
  const totpRes = makeRes();
  await totpHarness.auth.sendAdminSecurityPage(
    { session: { uid: 'admin' } },
    totpRes
  );
  assert.equal(totpHarness.securityOptions[0].totpEnabled, true);
  assert.equal(
    totpHarness.securityOptions[0].otpauthUri,
    'otpauth://TOTPSECRET/admin'
  );
  assert.equal(totpHarness.securityOptions[0].qrDataUrl, '');
  assert.equal(warnings[0][0], '[AdminSecurity] QR generation failed:');
  assert.equal(warnings[0][1], 'qr failed');

  const okHarness = makeHarness({ totpEnabled: true });
  const okRes = makeRes();
  await okHarness.auth.sendAdminSecurityPage(
    { session: { uid: 'admin' } },
    okRes
  );
  assert.equal(
    okHarness.securityOptions[0].qrDataUrl,
    'data:image/png;otpauth://TOTPSECRET/admin;420'
  );
}

{
  const noSecret = makeHarness({ getAdminSecret: () => '' });
  const noSecretRes = makeRes();
  noSecret.auth.adminUiAuth({ headers: {} }, noSecretRes, () => {});
  assert.equal(noSecretRes.statusCode, 404);
  assert.equal(noSecretRes.ended, true);

  const { auth, calls } = makeHarness();
  let nextCalled = 0;
  const reqSession = {
    session: { uid: 'admin' },
    method: 'GET',
    originalUrl: '/admin/?x=1',
    headers: {},
  };
  const resSession = makeRes();
  auth.adminUiAuth(reqSession, resSession, () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 1);
  assert.equal(calls.logins, 1);

  const otherRes = makeRes();
  auth.adminUiAuth(
    { ...reqSession, originalUrl: '/admin/users' },
    otherRes,
    () => {}
  );
  assert.equal(calls.logins, 1);

  const blockedHarness = makeHarness({ adminLoginBlocked: () => true });
  const blockedHtml = makeRes();
  blockedHarness.auth.adminUiAuth(
    { headers: { accept: 'text/html' } },
    blockedHtml,
    () => {}
  );
  assert.deepEqual(blockedHtml.redirectArgs, [303, '/admin/login']);
  const blockedJson = makeRes();
  blockedHarness.auth.adminUiAuth(
    { headers: { accept: 'application/json' } },
    blockedJson,
    () => {}
  );
  assert.equal(blockedJson.statusCode, 429);
  assert.deepEqual(blockedJson.body, { error: 'too_many_attempts' });

  const basicReq = {
    headers: {
      authorization: `Basic ${Buffer.from('admin:admin-secret').toString('base64')}`,
    },
  };
  let basicNext = false;
  const basicRes = makeRes();
  auth.adminUiAuth(basicReq, basicRes, () => {
    basicNext = true;
  });
  assert.equal(basicNext, true);
  assert.equal(calls.cleared, 1);
  assert.equal(calls.cookies, 1);
  assert.equal(basicRes.headers['Set-Cookie'], 'session=new-session');

  const badBasicReq = {
    headers: {
      accept: 'text/html',
      authorization: `Basic ${Buffer.from('admin:wrong').toString('base64')}`,
    },
  };
  const badBasicRes = makeRes();
  auth.adminUiAuth(badBasicReq, badBasicRes, () => {});
  assert.equal(calls.recorded, 1);
  assert.deepEqual(badBasicRes.redirectArgs, ['/admin/login']);

  const badJsonReq = {
    headers: {
      authorization: `Basic ${Buffer.from('admin:wrong').toString('base64')}`,
    },
  };
  const badJsonRes = makeRes();
  auth.adminUiAuth(badJsonReq, badJsonRes, () => {});
  assert.equal(calls.recorded, 2);
  assert.equal(badJsonRes.statusCode, 401);
  assert.deepEqual(badJsonRes.body, { error: 'admin_auth_required' });

  const totpHarness = makeHarness({ totpEnabled: true });
  let totpNext = false;
  const totpRes = makeRes();
  totpHarness.auth.adminUiAuth(
    basicReq,
    totpRes,
    () => {
      totpNext = true;
    }
  );
  assert.equal(totpNext, false);
  assert.equal(totpHarness.calls.recorded, 0);
  assert.equal(totpRes.statusCode, 401);
}

console.log('admin UI auth checks passed');
