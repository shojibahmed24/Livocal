import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

process.env.GCLOUD_PROJECT = 'demo-livocal';
const FIRESTORE_EMULATOR =
  process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const AUTH_EMULATOR =
  process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR;
if (!getApps().length) initializeApp({ projectId: 'demo-livocal' });
const db = getFirestore();
const auth = getAuth();
const port = 10099;
const base = `http://127.0.0.1:${port}`;
const backendDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

let child;
async function waitForHealth() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`${base}/health`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) return;
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('relay did not become healthy');
}

try {
  await auth.createUser({ uid: 'alice' }).catch(() => {});
  const customToken = await auth.createCustomToken('alice');
  const tokenRes = await fetch(
    `http://${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    }
  );
  assert.equal(tokenRes.status, 200, 'auth emulator token exchange');
  const tokenJson = await tokenRes.json();
  assert.ok(tokenJson.idToken, 'idToken present');

  const now = Date.now();
  const ts = (ms) => Timestamp.fromMillis(ms);
  await db.collection('calls').doc('http_c1').set({
    callerId: 'alice',
    calleeId: 'bob',
    translationEnabled: true,
    createdAt: ts(now - 120000),
    translationStartedAt: ts(now - 65000),
    status: 'connected',
  });
  await db
    .collection('users')
    .doc('alice')
    .collection('wallet')
    .doc('current')
    .set({ balanceMinutes: 5, trialMinutes: 0 });
  await db.collection('call_billing_records').doc('http_c1_1').set({
    callId: 'http_c1',
    callerId: 'alice',
    durationSeconds: 60,
    minuteIndex: 1,
  });

  child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'test',
      FIREBASE_SERVICE_ACCOUNT: '',
      FIRESTORE_EMULATOR_HOST: FIRESTORE_EMULATOR,
      FIREBASE_AUTH_EMULATOR_HOST: AUTH_EMULATOR,
      GCLOUD_PROJECT: 'demo-livocal',
      GEMINI_BOOT_PROBE: 'false',
      ADMIN_SECRET: 'test-admin-secret',
      OTP_SECRET: 'test-otp-secret',
      PUBLIC_ORIGIN: base,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout?.on('data', (chunk) => (logs += chunk.toString()));
  child.stderr?.on('data', (chunk) => (logs += chunk.toString()));

  await waitForHealth();
  const res = await fetch(`${base}/api/wallet/call-end`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenJson.idToken}`,
    },
    body: JSON.stringify({ callId: 'http_c1' }),
  });
  const body = await res.json();
  assert.equal(res.status, 200, `call-end status: ${JSON.stringify(body)}`);
  assert.equal(body.success, true);
  assert.equal(body.finalBilledMinutes, 2);

  const wallet = await db
    .collection('users')
    .doc('alice')
    .collection('wallet')
    .doc('current')
    .get();
  assert.equal(wallet.data().balanceMinutes, 4);

  // Replaying the endpoint must not deduct again.
  const replay = await fetch(`${base}/api/wallet/call-end`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenJson.idToken}`,
    },
    body: JSON.stringify({ callId: 'http_c1' }),
  });
  const replayBody = await replay.json();
  assert.equal(replay.status, 200);
  assert.equal(replayBody.finalBilledMinutes, 2);
  const walletAfter = await db
    .collection('users')
    .doc('alice')
    .collection('wallet')
    .doc('current')
    .get();
  assert.equal(walletAfter.data().balanceMinutes, 4);

  console.log('HTTP call-end harness: PASS');
} catch (err) {
  console.error('HTTP call-end harness: FAIL', err.message);
  if (child) console.error('relay logs (tail):', String(child.spawnargs));
  process.exitCode = 1;
} finally {
  if (child) child.kill();
}
