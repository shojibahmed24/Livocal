import assert from 'node:assert/strict';
import { registerOpsRoutes } from '../routes/ops.js';

function makeApp() {
  const routes = new Map();
  return {
    routes,
    post(path, ...handlers) {
      routes.set(path, handlers[handlers.length - 1]);
    },
  };
}

function makeRes() {
  return {
    statusCode: 200,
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

async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

function makeHarness(overrides = {}) {
  const app = makeApp();
  const logs = { events: [], info: [], warn: [], error: [] };
  const state = {
    firestore: { name: 'db' },
    account: { project_id: 'livocal-test' },
    messaging: { name: 'fcm' },
    ...overrides,
  };
  const pushes = [];
  registerOpsRoutes(app, {
    apiLimiter: () => {},
    rulesDeploySecret: 'deploy-key',
    getFirestore: () => state.firestore,
    getServiceAccount: () => state.account,
    getMessagingService: () => state.messaging,
    sendPushToUser: async (uid, payload) => {
      pushes.push({ uid, payload });
      return { successCount: 1 };
    },
    logAdminAuthEvent: (req, event, result) => {
      logs.events.push([event, result]);
    },
    deployFirestoreRulesFn:
      overrides.deployFirestoreRulesFn ||
      (async () => ({
        rulesetName: 'rules/1',
        project: 'livocal-test',
        updateTime: '2026-01-02T00:00:00.000Z',
      })),
    deployStorageRulesFn:
      overrides.deployStorageRulesFn ||
      (async () => ({
        rulesetName: 'storage/1',
        project: 'livocal-test',
        bucket: 'livocal.appspot.com',
        updateTime: '2026-01-02T00:00:00.000Z',
      })),
    enableFirestoreTtlFn:
      overrides.enableFirestoreTtlFn ||
      (async () => ({ results: [{ ok: true }, { ok: true }] })),
    startFirestoreExportFn:
      overrides.startFirestoreExportFn ||
      (async () => ({
        project: 'livocal-test',
        bucket: 'backup-bucket',
        prefix: 'firestore/export',
        operation: 'op-1',
        client: { name: 'client' },
      })),
    waitForFirestoreExportFn:
      overrides.waitForFirestoreExportFn ||
      (async () => ({ error: '' })),
    backupSkipReasonFn: overrides.backupSkipReasonFn || (() => ''),
    fsImpl: overrides.fsImpl || {
      readFileSync: () => 'service cloud.firestore {}',
    },
    pathImpl: overrides.pathImpl,
    projectRoot: '/project/backend',
    now: overrides.now || (() => new Date('2026-01-02T03:00:00.000Z')),
    logger: {
      log: (...args) => logs.info.push(args),
      warn: (...args) => logs.warn.push(args),
      error: (...args) => logs.error.push(args),
    },
  });
  return { app, logs, state, pushes };
}

{
  const { app } = makeHarness();
  assert.deepEqual(
    [...app.routes.keys()],
    [
      '/api/digest/run',
      '/api/ops/deploy-rules',
      '/api/ops/backup',
      '/api/ops/deploy-storage-rules',
      '/api/ops/enable-ttl',
    ]
  );
}

{
  const noSecret = makeHarness();
  registerOpsRoutes(noSecret.app, {
    apiLimiter: () => {},
    rulesDeploySecret: '',
    getFirestore: () => null,
    getServiceAccount: () => null,
    getMessagingService: () => null,
    sendPushToUser: async () => null,
    logAdminAuthEvent: () => {},
  });
  const res = makeRes();
  await noSecret.app.routes.get('/api/ops/deploy-rules')(
    { headers: {} },
    res
  );
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { error: 'rules_deploy_disabled' });
  const backupRes = makeRes();
  await noSecret.app.routes.get('/api/ops/backup')({ headers: {} }, backupRes);
  assert.equal(backupRes.statusCode, 503);
  assert.deepEqual(backupRes.body, { error: 'backup_disabled' });
}

{
  const { app, logs } = makeHarness();
  const deploy = app.routes.get('/api/ops/deploy-rules');

  const bad = makeRes();
  await deploy({ headers: { 'x-deploy-key': 'wrong' } }, bad);
  assert.equal(bad.statusCode, 401);
  assert.deepEqual(bad.body, { error: 'unauthorized' });

  const noCreds = makeHarness({ account: null });
  const noCredsRes = makeRes();
  await noCreds.app.routes.get('/api/ops/deploy-rules')(
    { headers: { 'x-deploy-key': 'deploy-key' } },
    noCredsRes
  );
  assert.equal(noCredsRes.statusCode, 503);
  assert.deepEqual(noCredsRes.body, {
    error: 'firebase_credentials_missing',
  });

  const ok = makeRes();
  await deploy(
    {
      headers: { 'x-deploy-key': 'deploy-key' },
      body: { rules: 'rules_version = "2";' },
    },
    ok
  );
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.body, {
    ok: true,
    project: 'livocal-test',
    ruleset: 'rules/1',
    updateTime: '2026-01-02T00:00:00.000Z',
  });
  assert.deepEqual(logs.events, [['rules_deploy', 'success']]);
}

{
  const missing = makeHarness({
    fsImpl: {
      readFileSync() {
        throw new Error('missing file');
      },
    },
  });
  const res = makeRes();
  await missing.app.routes.get('/api/ops/deploy-rules')(
    { headers: { 'x-deploy-key': 'deploy-key' }, body: {} },
    res
  );
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: 'rules_file_missing' });

  const fail = makeHarness({
    deployFirestoreRulesFn: async () => {
      throw new Error('INVALID_RULES_CONTENT');
    },
  });
  const failRes = makeRes();
  await fail.app.routes.get('/api/ops/deploy-rules')(
    {
      headers: { 'x-deploy-key': 'deploy-key' },
      body: { rules: 'bad' },
    },
    failRes
  );
  assert.equal(failRes.statusCode, 502);
  assert.deepEqual(failRes.body, {
    error: 'rules_deploy_failed',
    code: 'INVALID_RULES_CONTENT',
  });
  assert.deepEqual(fail.logs.events, [['rules_deploy', 'failed']]);

  const unknownFail = makeHarness({
    deployFirestoreRulesFn: async () => {
      throw new Error('boom');
    },
  });
  const unknownRes = makeRes();
  await unknownFail.app.routes.get('/api/ops/deploy-rules')(
    {
      headers: { 'x-deploy-key': 'deploy-key' },
      body: { rules: 'bad' },
    },
    unknownRes
  );
  assert.equal(unknownRes.body.code, 'upstream_error');
}

{
  const { app, logs } = makeHarness();
  const res = makeRes();
  await app.routes.get('/api/ops/deploy-storage-rules')(
    {
      headers: { 'x-deploy-key': 'deploy-key' },
      body: { storageRules: 'rules_version = "2";' },
    },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    ok: true,
    project: 'livocal-test',
    bucket: 'livocal.appspot.com',
    ruleset: 'storage/1',
    updateTime: '2026-01-02T00:00:00.000Z',
  });
  assert.deepEqual(logs.events, [['storage_rules_deploy', 'success']]);
}

{
  const skipHarness = makeHarness({
    backupSkipReasonFn: () => 'recent_backup',
  });
  skipHarness.state.firestore = {
    collection() {
      return {
        doc() {
          return {
            async get() {
              return { exists: false };
            },
            async set() {},
          };
        },
      };
    },
  };
  const skipRes = makeRes();
  await skipHarness.app.routes.get('/api/ops/backup')(
    { headers: { 'x-deploy-key': 'deploy-key' }, body: {} },
    skipRes
  );
  assert.equal(skipRes.statusCode, 200);
  assert.equal(skipRes.body.skipped, true);
  assert.equal(skipRes.body.reason, 'recent_backup');

  const sets = [];
  let statusRead = false;
  const backupHarness = makeHarness({
    startFirestoreExportFn: async (options) => {
      assert.deepEqual(options, {
        serviceAccount: { project_id: 'livocal-test' },
        bucket: '',
      });
      return {
        project: 'livocal-test',
        bucket: 'backup-bucket',
        prefix: 'firestore/export',
        operation: 'op-1',
        client: { name: 'client' },
      };
    },
    waitForFirestoreExportFn: async (options) => {
      assert.equal(options.operation, 'op-1');
      return { error: '' };
    },
  });
  backupHarness.state.firestore = {
    collection() {
      return {
        doc() {
          return {
            async get() {
              statusRead = true;
              return { exists: false };
            },
            async set(data, options) {
              sets.push({ data, options });
            },
          };
        },
      };
    },
  };
  const res = makeRes();
  await backupHarness.app.routes.get('/api/ops/backup')(
    { headers: { 'x-deploy-key': 'deploy-key' }, body: {} },
    res
  );
  assert.equal(statusRead, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'running');
  await flush();
  assert.equal(sets.length, 2);
  assert.equal(sets[0].data.status, 'running');
  assert.equal(sets[1].data.status, 'completed');
}

{
  const { app, logs } = makeHarness({
    enableFirestoreTtlFn: async () => ({
      results: [{ ok: true }, { ok: false }],
    }),
  });
  const res = makeRes();
  await app.routes.get('/api/ops/enable-ttl')(
    { headers: { 'x-deploy-key': 'deploy-key' } },
    res
  );
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.results.length, 2);
  assert.deepEqual(logs.events, [['ttl_enable', 'success']]);
}

{
  const oldSecret = process.env.DIGEST_SECRET;
  try {
    delete process.env.DIGEST_SECRET;
    const noSecret = makeHarness();
    const noSecretRes = makeRes();
    await noSecret.app.routes.get('/api/digest/run')({ headers: {} }, noSecretRes);
    assert.equal(noSecretRes.statusCode, 503);
    assert.deepEqual(noSecretRes.body, { error: 'digest_disabled' });

    process.env.DIGEST_SECRET = 'digest-key';
    const bad = makeHarness();
    const badRes = makeRes();
    await bad.app.routes.get('/api/digest/run')(
      { headers: { 'x-digest-key': 'bad' } },
      badRes
    );
    assert.equal(badRes.statusCode, 401);

    const unavailable = makeHarness({ firestore: null });
    const unavailableRes = makeRes();
    await unavailable.app.routes.get('/api/digest/run')(
      { headers: { 'x-digest-key': 'digest-key' } },
      unavailableRes
    );
    assert.equal(unavailableRes.statusCode, 503);

    const pushPayloads = [];
    const digest = makeHarness({
      now: () => new Date('2026-01-02T03:00:00.000Z'),
    });
    digest.pushes.length = 0;
    const queryCalls = [];
    digest.state.firestore = {
      collection(name) {
        assert.equal(name, 'bookings');
        return {
          where(field, op, value) {
            queryCalls.push([field, op, value]);
            return {
              async get() {
                return {
                  docs: [
                    {
                      data: () => ({
                        status: 'confirmed',
                        hostUid: 'h1',
                        startAt: '2026-01-02T05:00:00.000Z',
                        guestName: 'A',
                      }),
                    },
                    {
                      data: () => ({
                        status: 'confirmed',
                        hostUid: 'h1',
                        startAt: '2026-01-02T04:00:00.000Z',
                        guestName: 'B',
                      }),
                    },
                    {
                      data: () => ({
                        status: 'cancelled',
                        hostUid: 'h2',
                        startAt: '2026-01-02T06:00:00.000Z',
                        guestName: 'C',
                      }),
                    },
                  ],
                };
              },
            };
          },
        };
      },
    };
    registerOpsRoutes(digest.app, {
      apiLimiter: () => {},
      rulesDeploySecret: 'deploy-key',
      getFirestore: () => digest.state.firestore,
      getServiceAccount: () => digest.state.account,
      getMessagingService: () => digest.state.messaging,
      sendPushToUser: async (uid, payload) => {
        pushPayloads.push({ uid, payload });
        return { successCount: 1 };
      },
      logAdminAuthEvent: () => {},
      now: () => new Date('2026-01-02T03:00:00.000Z'),
      logger: {
        log() {},
        warn() {},
        error() {},
      },
    });
    const digestRes = makeRes();
    await digest.app.routes.get('/api/digest/run')(
      { headers: { 'x-digest-key': 'digest-key' } },
      digestRes
    );
    assert.equal(queryCalls.length, 1);
    assert.equal(queryCalls[0][0], 'startAt');
    assert.equal(queryCalls[0][1], '>=');
    assert.deepEqual(digestRes.body, { ok: true, bookings: 2, hosts: 1 });
    assert.equal(pushPayloads.length, 1);
    assert.equal(pushPayloads[0].uid, 'h1');
    assert.equal(
      pushPayloads[0].payload.notification.title,
      'Today: 2 bookings'
    );
    assert.match(pushPayloads[0].payload.notification.body, /^B at /);
  } finally {
    if (oldSecret === undefined) delete process.env.DIGEST_SECRET;
    else process.env.DIGEST_SECRET = oldSecret;
  }
}

console.log('ops routes checks passed');
