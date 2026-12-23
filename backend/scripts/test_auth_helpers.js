import assert from 'node:assert/strict';
import { createAuthHelpers } from '../services/auth/helpers.js';

function makeRes() {
  return {
    statusCode: 0,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function makeHarness(overrides = {}) {
  const calls = { passwordReads: [], challenges: [] };
  const fieldTimestamp = {
    fromMillis: (ms) => ({ __millis: ms }),
  };
  const firestore = {
    collection(name) {
      if (name === 'auth_passwords') {
        return {
          doc(uid) {
            return {
              async get() {
                calls.passwordReads.push(uid);
                if (overrides.passwordReadError) {
                  throw new Error('password read failed');
                }
                const data = overrides.passwords?.[uid];
                return {
                  exists: data !== undefined,
                  data: () => ({ ...(data || {}) }),
                };
              },
            };
          },
        };
      }
      if (name === 'twofa_challenges') {
        return {
          doc(id) {
            return {
              async set(data) {
                calls.challenges.push({ id, data });
              },
            };
          },
        };
      }
      throw new Error(`unexpected collection ${name}`);
    },
  };
  const helpers = createAuthHelpers({
    getFirestore: () => (overrides.noDb ? null : firestore),
    getAuthService: () => overrides.auth ?? null,
    getAppCheck: () => overrides.appCheck || { verifyToken: async () => {} },
    verifyAuthFreshness: (user) =>
      overrides.freshness
        ? overrides.freshness(user)
        : user?.fresh
          ? { ok: true }
          : { ok: false, status: 403, error: 'REAUTH_REQUIRED' },
    verifyAccountReauth: async (options) => ({
      ok: options.verifyPasswordFn(options.currentPassword) &&
        options.verifySecondFactorFn(options.totpCode),
      options,
    }),
    verifyPassword: (value) => value === 'correct-password',
    verifySecondFactor: (code) => code === '123456',
    isTwoFactorEnabled: async () => Boolean(overrides.twoFactorEnabled),
    fieldTimestamp,
    twoFactorChallenges: 'twofa_challenges',
    now: () => 1767312000000,
    logger: { error() {}, warn() {} },
    ...overrides.factory,
  });
  return { helpers, calls };
}

{
  const { helpers } = makeHarness();
  assert.deepEqual(await helpers.verifyAppCheckToken(''), {
    ok: false,
    reason: 'missing',
  });
  assert.deepEqual(await helpers.verifyAppCheckToken('too-short'), {
    ok: false,
    reason: 'missing',
  });
  assert.deepEqual(await helpers.verifyAppCheckToken('a'.repeat(20)), {
    ok: true,
  });
  const failed = makeHarness({
    appCheck: {
      async verifyToken() {
        throw new Error('invalid appcheck');
      },
    },
  });
  assert.deepEqual(await failed.helpers.verifyAppCheckToken('a'.repeat(20)), {
    ok: false,
    reason: 'invalid appcheck',
  });
}

{
  const { helpers } = makeHarness();
  const invalidRes = makeRes();
  await helpers.authenticateRequest({ headers: {} }, invalidRes, () => {});
  assert.equal(invalidRes.statusCode, 401);
  assert.match(invalidRes.body.error, /Missing or malformed/);

  const emptyRes = makeRes();
  await helpers.authenticateRequest(
    { headers: { authorization: 'Bearer   ' } },
    emptyRes,
    () => {}
  );
  assert.equal(emptyRes.statusCode, 401);
  assert.equal(emptyRes.body.error, 'Empty Bearer token provided.');

  const noAuthRes = makeRes();
  await helpers.authenticateRequest(
    { headers: { authorization: 'Bearer token' } },
    noAuthRes,
    () => {}
  );
  assert.equal(noAuthRes.statusCode, 503);

  const decoded = { uid: 'u1' };
  const good = makeHarness({
    auth: {
      async verifyIdToken(token) {
        assert.equal(token, 'token');
        return decoded;
      },
    },
  });
  const req = { headers: { authorization: 'Bearer token' } };
  let nextCalls = 0;
  await good.helpers.authenticateRequest(req, makeRes(), () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 1);
  assert.equal(req.user, decoded);

  const badAuth = makeHarness({
    auth: {
      async verifyIdToken() {
        throw new Error('expired');
      },
    },
  });
  const badRes = makeRes();
  await badAuth.helpers.authenticateRequest(
    { headers: { authorization: 'Bearer token' } },
    badRes,
    () => {}
  );
  assert.equal(badRes.statusCode, 401);
  assert.match(badRes.body.error, /Invalid or expired/);
}

{
  const { helpers } = makeHarness();
  let nextCalls = 0;
  const okRes = makeRes();
  helpers.requireFreshAuth({ user: { fresh: true } }, okRes, () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 1);
  const staleRes = makeRes();
  helpers.requireFreshAuth({ user: { fresh: false } }, staleRes, () => {});
  assert.equal(staleRes.statusCode, 403);
  assert.deepEqual(staleRes.body, { error: 'REAUTH_REQUIRED' });
}

{
  const { helpers, calls } = makeHarness({
    passwords: {
      u1: { passwordHash: 'hash', enabled: true },
      u2: { enabled: false },
    },
    twoFactorEnabled: true,
  });
  assert.equal(helpers.passwordDoc('u1').collection, undefined);
  assert.equal(await helpers.hasPassword('u1'), true);
  assert.equal(await helpers.hasPassword('u2'), false);
  assert.equal(await helpers.hasPassword(''), false);
  assert.equal(await helpers.hasPassword('missing'), false);

  const noDb = makeHarness({ noDb: true });
  assert.equal(await noDb.helpers.hasPassword('u1'), false);

  const failRead = makeHarness({ passwordReadError: true });
  assert.equal(await failRead.helpers.hasPassword('u1'), false);

  const reauth = await helpers.requireAccountReauth('u1', {
    currentPassword: 'correct-password',
    totpCode: '123456',
  });
  assert.equal(reauth.ok, true);
  assert.equal(reauth.options.uid, 'u1');
  assert.equal(reauth.options.passwordData.passwordHash, 'hash');
  assert.equal(reauth.options.twoFactorEnabled, true);
  assert.deepEqual(calls.passwordReads.slice(-1), ['u1']);

  const badReauth = await helpers.requireAccountReauth('u1', {
    currentPassword: 'wrong',
    totpCode: '000000',
  });
  assert.equal(badReauth.ok, false);

  const challengeId = await helpers.createPasswordChallenge('u1');
  assert.equal(typeof challengeId, 'string');
  assert.ok(challengeId.length > 10);
  assert.equal(calls.challenges.length, 1);
  assert.equal(calls.challenges[0].id, challengeId);
  assert.deepEqual(calls.challenges[0].data, {
    uid: 'u1',
    used: false,
    expiresAt: { __millis: 1767312300000 },
    createdAt: '2026-01-02T00:00:00.000Z',
  });
}

{
  const authCalls = [];
  const authService = {
    async getUserByPhoneNumber(phone) {
      authCalls.push(['phone', phone]);
      if (phone === '+8801712345678') return { uid: 'auth-uid' };
      if (phone === '+8801700000000') {
        const err = new Error('operation not allowed');
        err.code = 'auth/operation-not-allowed';
        throw err;
      }
      if (phone === '+8801799999999') {
        const err = new Error('not found');
        err.code = 'auth/user-not-found';
        throw err;
      }
      const err = new Error('other phone error');
      throw err;
    },
    async getUser(uid) {
      authCalls.push(['uid', uid]);
      if (uid === 'phone_8801700000000') return { uid };
      if (uid === 'phone_8801799999999') {
        const err = new Error('missing');
        err.code = 'auth/user-not-found';
        throw err;
      }
      const err = new Error('other');
      err.code = 'auth/internal-error';
      throw err;
    },
  };
  const { helpers } = makeHarness({ auth: authService });
  assert.deepEqual(await helpers.findAuthUserByPhone('+8801712345678'), {
    uid: 'auth-uid',
  });
  const fallbackResult = await helpers.findAuthUserByPhone('+8801700000000');
  assert.deepEqual(fallbackResult, { uid: 'phone_8801700000000' });
  assert.equal(await helpers.findAuthUserByPhone('+8801799999999'), null);
  await assert.rejects(
    () => helpers.findAuthUserByPhone('12345678'),
    /other/
  );
}

{
  const { helpers } = makeHarness();
  const errorRes = makeRes();
  helpers.sendOtpError(errorRes, {
    status: 429,
    code: 'OTP_RATE_LIMIT',
    message: 'slow down',
    retryAfter: 60,
  });
  assert.equal(errorRes.statusCode, 429);
  assert.deepEqual(errorRes.body, {
    error: 'OTP_RATE_LIMIT',
    message: 'slow down',
    retryAfter: 60,
  });

  const serverRes = makeRes();
  helpers.sendOtpError(serverRes, { status: 500, message: 'smtp failure' });
  assert.equal(serverRes.statusCode, 500);
  assert.deepEqual(serverRes.body, {
    error: 'OTP_ERROR',
    message: 'OTP service is temporarily unavailable.',
  });
}

console.log('auth helper checks passed');
