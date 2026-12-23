import assert from 'node:assert/strict';

process.env.ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || 'test-admin-request-auth-secret';
const session = await import('../services/admin/session.js');
const { createAdminRequestAuth } = await import(
  '../services/admin/request_auth.js'
);

function makeRes() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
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

{
  const added = [];
  const auth = createAdminRequestAuth({
    getFirestore: () => ({
      collection(name) {
        assert.equal(name, 'admin_audit');
        return {
          add(row) {
            added.push(row);
            return Promise.resolve();
          },
        };
      },
    }),
  });
  const token = session.createAdminSession('admin');
  const req = {
    headers: {
      cookie: `${session.ADMIN_SESSION_COOKIE}=${token}`,
      'user-agent': 'A'.repeat(250),
    },
    method: 'POST',
    originalUrl: '/api/admin/test?x=1',
    ip: '203.0.113.5',
  };
  assert.equal(auth.currentAdminSession(req).uid, 'admin');
  assert.equal(
    auth.currentAdminSession({ headers: { cookie: `${session.ADMIN_SESSION_COOKIE}=bad` } }),
    null
  );
  assert.equal(auth.currentAdminSession({ headers: {} }), null);

  auth.logAdminAuthEvent(req, 'test_event', 'success');
  assert.equal(added.length, 1);
  assert.equal(added[0].event, 'test_event');
  assert.equal(added[0].result, 'success');
  assert.equal(added[0].method, 'POST');
  assert.equal(added[0].path, '/api/admin/test');
  assert.equal(added[0].ip, '203.0.113.5');
  assert.equal(added[0].ua.length, 180);
  assert.ok(Number.isFinite(added[0].atMs));
}

{
  let addedCalls = 0;
  const noDb = createAdminRequestAuth({ getFirestore: () => null });
  noDb.logAdminAuthEvent({ method: 'GET', headers: {} }, 'x', 'y');
  const syncThrow = createAdminRequestAuth({
    getFirestore: () => ({
      collection() {
        addedCalls += 1;
        return {
          add() {
            throw new Error('offline');
          },
        };
      },
    }),
  });
  syncThrow.logAdminAuthEvent({ method: 'GET', headers: {} }, 'x', 'y');
  assert.equal(addedCalls, 1);
}

{
  const auth = createAdminRequestAuth({ getFirestore: () => null });
  const res = makeRes();
  const first = auth.loginCsrf({ headers: {} }, res);
  assert.ok(first.length >= 16);
  assert.match(
    res.headers['Set-Cookie'],
    new RegExp(`^${session.ADMIN_CSRF_COOKIE}=${first};`)
  );
  const existingRes = makeRes();
  const same = auth.loginCsrf(
    { headers: { cookie: `${session.ADMIN_CSRF_COOKIE}=existing-token` } },
    existingRes
  );
  assert.equal(same, 'existing-token');

  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    assert.equal(
      auth.requireAdminCsrf({ method, headers: {} }, makeRes()),
      true
    );
  }
  const getRes = makeRes();
  assert.equal(auth.requireAdminCsrf({ method: 'GET', headers: {} }, getRes), true);
  assert.equal(getRes.statusCode, 200);

  const missingRes = makeRes();
  assert.equal(
    auth.requireAdminCsrf({ method: 'POST', headers: {} }, missingRes),
    false
  );
  assert.equal(missingRes.statusCode, 403);
  assert.deepEqual(missingRes.body, {
    error: 'csrf_failed',
    message: 'CSRF token missing or invalid.',
  });

  const cookie = `${session.ADMIN_CSRF_COOKIE}=csrf-token`;
  assert.equal(
    auth.requireAdminCsrf(
      {
        method: 'POST',
        headers: { cookie, 'x-csrf-token': 'csrf-token' },
      },
      makeRes()
    ),
    true
  );
  assert.equal(
    auth.requireAdminCsrf(
      {
        method: 'DELETE',
        headers: { cookie },
        body: { csrf: 'csrf-token' },
      },
      makeRes()
    ),
    true
  );
  assert.equal(
    auth.requireAdminCsrf(
      {
        method: 'POST',
        headers: { cookie, 'x-csrf-token': 'wrong' },
      },
      makeRes()
    ),
    false
  );
}

console.log('admin request auth checks passed');
