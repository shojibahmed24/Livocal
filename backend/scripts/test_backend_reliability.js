import assert from 'node:assert/strict';
import fs from 'node:fs';

process.env.OTP_SECRET = 'test-otp-secret-for-reliability-suite';
process.env.SMSBD_USER = 'test-user';
process.env.SMSBD_PASSWORD = 'test-pass';
process.env.OTP_DAILY_GLOBAL_LIMIT = '100';

const { sendOtp } = await import('../services/otp/index.js');
const { backupSkipReason } = await import('../services/backup_guard.js');

class FakeFirestore {
  constructor() {
    this.docs = new Map();
  }
  collection(name) {
    return {
      doc: (id) => ({ __ref: true, path: `${name}/${id}`, collection: name, id }),
    };
  }
  async runTransaction(fn) {
    const staged = new Map();
    const read = (ref) => {
      const path = ref.path;
      if (staged.has(path)) {
        const entry = staged.get(path);
        return {
          exists: entry.type === 'set',
          data: () => ({ ...(entry.data || {}) }),
        };
      }
      const value = this.docs.get(path);
      return {
        exists: value !== undefined,
        data: () => ({ ...(value || {}) }),
      };
    };
    const tx = {
      get: async (ref) => read(ref),
      set: (ref, data, options = {}) => {
        staged.set(ref.path, {
          type: 'set',
          data: { ...data },
          merge: options.merge === true,
        });
      },
      delete: (ref) => {
        staged.set(ref.path, { type: 'delete' });
      },
    };
    const result = await fn(tx);
    for (const [path, op] of staged) {
      if (op.type === 'delete') {
        this.docs.delete(path);
        continue;
      }
      const existing = op.merge && !String(path).startsWith('otp_quota/')
        ? this.docs.get(path) || {}
        : {};
      this.docs.set(path, { ...existing, ...op.data });
    }
    return result;
  }
}

const now = Date.UTC(2026, 11, 23, 10, 0, 0);
const day = new Date(now).toISOString().slice(0, 10);

// Cooldown rejection happens before quota reservation: quota stays unchanged.
{
  const db = new FakeFirestore();
  await sendOtp({
    firestore: db,
    phone: '+8801712345678',
    now,
    deliver: async () => {},
  });
  assert.equal(db.docs.get(`otp_quota/${day}`).count, 1);
  await assert.rejects(
    sendOtp({
      firestore: db,
      phone: '+8801712345678',
      now: now + 1000,
      deliver: async () => {},
    }),
    (err) => err.code === 'OTP_RATE_LIMIT'
  );
  assert.equal(
    db.docs.get(`otp_quota/${day}`).count,
    1,
    'rate-limited request must not consume daily quota'
  );
}

// Provider delivery failure rolls back the reserved quota and code.
{
  const db = new FakeFirestore();
  await assert.rejects(
    sendOtp({
      firestore: db,
      phone: '+8801712345679',
      now,
      deliver: async () => {
        throw new Error('provider down');
      },
    }),
    (err) => err.code === 'OTP_SEND_FAILED'
  );
  assert.equal(db.docs.get(`otp_quota/${day}`)?.count || 0, 0);
  const otpEntries = [...db.docs.keys()].filter((key) => key.startsWith('otp_codes/'));
  assert.equal(otpEntries.length, 0, 'failed delivery does not leave a code behind');
}

// Durable daily quota persists per day document and is enforced atomically.
{
  const db = new FakeFirestore();
  for (let i = 0; i < 100; i += 1) {
    const phone = `+88017${String(i).padStart(8, '0')}`;
    await sendOtp({
      firestore: db,
      phone,
      now,
      deliver: async () => {},
    });
  }
  assert.equal(db.docs.get(`otp_quota/${day}`).count, 100);
  await assert.rejects(
    sendOtp({
      firestore: db,
      phone: '+8801712349999',
      now,
      deliver: async () => {},
    }),
    (err) => err.code === 'OTP_DAILY_LIMIT'
  );
  assert.equal(db.docs.get(`otp_quota/${day}`).count, 100);
}

// Backup marker guard allows retry after a stale running marker.
{
  const fresh = new Date(now - 60 * 1000).toISOString();
  const stale = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  assert.equal(backupSkipReason({ status: 'running', startedAt: fresh }, now), 'already_running');
  assert.equal(backupSkipReason({ status: 'running', startedAt: stale }, now), '');
  assert.equal(backupSkipReason({ status: 'running' }, now), '');
  assert.equal(backupSkipReason({ status: 'completed', startedAt: fresh }, now), 'recent_backup');
  assert.equal(backupSkipReason({ status: 'failed', startedAt: fresh }, now), '');
  assert.equal(backupSkipReason({ status: 'completed', startedAt: stale }, now), '');
}

// Static guardrails for the backend reliability batch.
const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const inputGuard = fs.readFileSync(
  new URL('../services/http/input_guard.js', import.meta.url),
  'utf8'
);
assert.ok(inputGuard.includes('FORBIDDEN_INPUT_KEYS'), 'prototype-key input guard exists');
assert.ok(server.includes('hasForbiddenInputKey'), 'server uses prototype-key input guard');
assert.ok(server.includes('payload_too_large'), 'oversized bodies map to 4xx');
assert.ok(server.includes('invalid_json'), 'malformed JSON maps to 4xx');
assert.ok(server.includes('requireFreshAuth'), 'fresh-auth middleware exists');
assert.ok(
  /\/api\/account\/2fa\/setup[\s\S]{0,160}requireFreshAuth/.test(server),
  '2FA setup requires fresh auth'
);
assert.ok(
  /\/api\/account\/2fa\/enable[\s\S]{0,160}requireFreshAuth/.test(server),
  '2FA enable requires fresh auth'
);
const supabaseHealth = fs.readFileSync(
  new URL('../services/health/supabase_bucket.js', import.meta.url),
  'utf8'
);
assert.ok(
  supabaseHealth.includes('supabaseBucketFailedAt') &&
    server.includes('createSupabaseBucketHealth'),
  'Supabase failed init retries with backoff'
);
const opsRoutes = fs.readFileSync(
  new URL('../routes/ops.js', import.meta.url),
  'utf8'
);
assert.ok(
  opsRoutes.includes('backupSkipReasonFn(status') &&
    server.includes('registerOpsRoutes'),
  'backup route uses stale-marker guard'
);
assert.ok(server.includes('const escapeHtml'), 'feedback email escapes all fields');
assert.ok(server.includes('supportThreads'), 'account export includes support threads');
assert.ok(server.includes('collectionManifest') || server.includes('manifest:'), 'account export has a manifest');
assert.ok(server.includes("fetchMerged('call_billing_records'"), 'account export includes billing records');
assert.ok(server.includes('profiles_slug') && server.includes("where('uid', '==', uid)"), 'stale slug claims are removed');
assert.ok(server.includes('runTransaction') && server.includes('bookingRef'), 'booking create uses transaction');
assert.ok(server.includes('feedbackLimiter') && server.includes('buyerSupportLimiter'), 'write rate limits exist');
assert.ok(server.includes('shouldCountProfileView'), 'profile view throttle is bounded helper');
assert.ok(server.includes('profilePageLimiter'), 'public profile pages are rate limited');
assert.ok(server.includes('FAIL-CLOSED') && server.includes('process.exit(1)'), 'startup fails closed');

const indexes = JSON.parse(
  fs.readFileSync(new URL('../../firestore.indexes.json', import.meta.url), 'utf8')
);
const groups = indexes.indexes.map((idx) => idx.collectionGroup);
assert.ok(groups.includes('recharge_transactions'), 'recharge duplicate query index added');
assert.ok(groups.includes('p2p_transfers'), 'P2P duplicate query index added');
assert.ok(
  indexes.fieldOverrides.some(
    (row) => row.collectionGroup === 'otp_quota' && row.fieldPath === 'expiresAt' && row.ttl === true
  ),
  'OTP quota TTL added'
);

const dockerfile = fs.readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
for (const dir of ['pages', 'services', 'public', 'scripts']) {
  assert.ok(dockerfile.includes(`COPY ${dir} ./${dir}`), `Dockerfile copies ${dir}`);
}
assert.ok(dockerfile.includes('node:22-alpine'), 'Dockerfile uses Node 22');
assert.ok(dockerfile.includes('--omit=dev'), 'Dockerfile omits dev dependencies');

console.log('Backend reliability checks: PASS');
