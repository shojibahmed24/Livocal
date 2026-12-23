import assert from 'node:assert/strict';
import { createSupabaseBucketHealth } from '../services/health/supabase_bucket.js';

const config = {
  ready: true,
  url: 'https://example.supabase.co',
  serviceRoleKey: 'service-key',
  chatBucket: 'chat-files',
};

{
  const calls = [];
  const health = createSupabaseBucketHealth({
    ...config,
    ready: false,
    fetchImpl: async (...args) => {
      calls.push(args);
    },
    logger: { error() {} },
  });
  assert.equal(await health.ensureSupabaseBucket(), false);
  assert.equal(await health.checkSupabaseBucket(), 'not_configured');
  assert.equal(calls.length, 0);
}

{
  let clock = 1_000_000;
  let fetchCount = 0;
  let publicValue = false;
  const errors = [];
  const health = createSupabaseBucketHealth({
    ...config,
    now: () => clock,
    logger: { error: (...args) => errors.push(args) },
    fetchImpl: async (url, options) => {
      fetchCount += 1;
      assert.equal(options.headers.Authorization, 'Bearer service-key');
      assert.match(url, /\/storage\/v1\/bucket\/chat-files$/);
      return {
        ok: true,
        status: 200,
        async json() {
          return { public: publicValue };
        },
      };
    },
  });
  assert.equal(await health.checkSupabaseBucket(), 'private');
  assert.equal(fetchCount, 2, 'ensure check plus explicit health check');
  assert.equal(await health.ensureSupabaseBucket(), true);
  assert.equal(fetchCount, 2);
  assert.equal(await health.checkSupabaseBucket(), 'private');
  assert.equal(fetchCount, 2, 'health result cached for 60 seconds');
  clock += 60_001;
  publicValue = true;
  assert.equal(await health.checkSupabaseBucket(), 'public');
  assert.equal(fetchCount, 3);
  assert.deepEqual(errors, []);
}

{
  let clock = 2_000_000;
  let fetchCount = 0;
  let postStatus = 500;
  const errors = [];
  const health = createSupabaseBucketHealth({
    ...config,
    now: () => clock,
    logger: { error: (...args) => errors.push(args) },
    fetchImpl: async (url, options = {}) => {
      fetchCount += 1;
      if (options.method === 'POST') {
        assert.equal(url, 'https://example.supabase.co/storage/v1/bucket');
        assert.equal(options.headers['Content-Type'], 'application/json');
        assert.deepEqual(JSON.parse(options.body), {
          id: 'chat-files',
          name: 'chat-files',
          public: false,
        });
        return {
          ok: postStatus === 200,
          status: postStatus,
          async text() {
            return 'create denied';
          },
        };
      }
      return {
        ok: false,
        status: 404,
        async text() {
          return 'missing';
        },
      };
    },
  });
  assert.equal(await health.ensureSupabaseBucket(), false);
  assert.equal(fetchCount, 2);
  assert.ok(errors.some((row) => row[0] === '[Supabase] create bucket'));
  assert.ok(errors.some((row) => String(row[2]).includes('create denied')));
  assert.equal(await health.ensureSupabaseBucket(), false);
  assert.equal(fetchCount, 2, 'backoff skips retry immediately');
  clock += 29_999;
  assert.equal(await health.ensureSupabaseBucket(), false);
  assert.equal(fetchCount, 2);
  clock += 1;
  postStatus = 409;
  assert.equal(await health.ensureSupabaseBucket(), true);
  assert.equal(fetchCount, 4, '409 means the bucket already exists');
  assert.equal(await health.ensureSupabaseBucket(), true);
  assert.equal(fetchCount, 4);
}

{
  let clock = 3_000_000;
  const health = createSupabaseBucketHealth({
    ...config,
    now: () => clock,
    logger: { error() {} },
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(await health.checkSupabaseBucket(), 'error');
  assert.equal(await health.checkSupabaseBucket(), 'error');
  clock += 60_001;
  assert.equal(await health.checkSupabaseBucket(), 'error');
}

{
  let clock = 4_000_000;
  const health = createSupabaseBucketHealth({
    ...config,
    now: () => clock,
    logger: { error() {} },
    fetchImpl: async (url, options = {}) => {
      if (options.method === 'POST') {
        return { ok: true, status: 200 };
      }
      if (url.endsWith('/bucket/chat-files')) {
        return {
          ok: false,
          status: 503,
          async text() {
            return 'x'.repeat(300);
          },
        };
      }
      return { ok: false, status: 500 };
    },
  });
  assert.equal(await health.checkSupabaseBucket(), 'http_503');
}

console.log('supabase bucket health checks passed');
