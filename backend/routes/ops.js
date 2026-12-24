/** Internal digest and ops routes (deploy rules/storage rules, backup, TTL). */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { deployFirestoreRules } from '../services/deploy_rules.js';
import { deployStorageRules } from '../services/deploy_storage_rules.js';
import { enableFirestoreTtl } from '../services/enable_ttl.js';
import {
  startFirestoreExport,
  waitForFirestoreExport,
} from '../services/firestore_backup.js';
import { backupSkipReason } from '../services/backup_guard.js';
import { safeEqualSecret } from '../services/security/secrets.js';

export function registerOpsRoutes(
  app,
  {
    apiLimiter,
    rulesDeploySecret,
    getFirestore,
    getServiceAccount,
    getMessagingService,
    sendPushToUser,
    logAdminAuthEvent,
    deployFirestoreRulesFn = deployFirestoreRules,
    deployStorageRulesFn = deployStorageRules,
    enableFirestoreTtlFn = enableFirestoreTtl,
    startFirestoreExportFn = startFirestoreExport,
    waitForFirestoreExportFn = waitForFirestoreExport,
    backupSkipReasonFn = backupSkipReason,
    fsImpl = fs,
    pathImpl = path,
    projectRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '..'
    ),
    now = () => new Date(),
    logger = console,
  } = {}
) {
  // Daily booking digest (free GitHub Actions cron calls this with a secret).
  app.post('/api/digest/run', async (req, res) => {
    const secret = process.env.DIGEST_SECRET || '';
    if (!secret) return res.status(503).json({ error: 'digest_disabled' });
    if (req.headers['x-digest-key'] !== secret) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const firestoreDb = getFirestore();
    if (!firestoreDb || !getMessagingService()) {
      return res.status(503).json({ error: 'unavailable' });
    }

    try {
      const dateKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now());
      const start = new Date(`${dateKey}T00:00:00+06:00`);
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

      const snap = await firestoreDb
        .collection('bookings')
        .where('startAt', '>=', start.toISOString())
        .get();
      const today = snap.docs
        .map((doc) => doc.data())
        .filter(
          (row) =>
            row.status !== 'cancelled' &&
            Date.parse(row.startAt) < end.getTime()
        );

      const byHost = new Map();
      for (const row of today) {
        const list = byHost.get(row.hostUid) || [];
        list.push(row);
        byHost.set(row.hostUid, list);
      }

      let sent = 0;
      for (const [hostUid, rows] of byHost.entries()) {
        try {
          const first = rows
            .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0];
          const time = new Date(first.startAt).toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Dhaka',
          });
          const result = await sendPushToUser(hostUid, {
            notification: {
              title: `Today: ${rows.length} booking${rows.length > 1 ? 's' : ''}`,
              body: `${first.guestName || 'Guest'} at ${time}`,
            },
            data: { type: 'DAILY_DIGEST' },
            android: {
              priority: 'high',
              notification: {
                channelId: 'livocal_messages',
                defaultSound: true,
              },
            },
          });
          if (result) sent += 1;
        } catch (pushErr) {
          logger.error('[Digest] push failed:', pushErr.message);
        }
      }

      return res.json({ ok: true, bookings: today.length, hosts: sent });
    } catch (err) {
      logger.error('[Digest] error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  });

  // Ops: deploy Firestore rules from the repo.
  // Uses the relay's existing Firebase service account, so production rules can
  // be updated without a separate GitHub/GCP secret. Protected by a dedicated
  // RULES_DEPLOY_SECRET (falls back to DIGEST_SECRET) and logged to admin_audit.
  app.post('/api/ops/deploy-rules', apiLimiter, async (req, res) => {
    if (!rulesDeploySecret) {
      return res.status(503).json({ error: 'rules_deploy_disabled' });
    }
    if (!safeEqualSecret(req.headers['x-deploy-key'], rulesDeploySecret)) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const serviceAccount = getServiceAccount();
    if (!serviceAccount) {
      return res.status(503).json({ error: 'firebase_credentials_missing' });
    }

    let rulesContent = '';
    if (typeof req.body?.rules === 'string' && req.body.rules.trim()) {
      rulesContent = req.body.rules;
    } else {
      try {
        rulesContent = fsImpl.readFileSync(
          pathImpl.resolve(projectRoot, 'firestore.rules'),
          'utf8'
        );
      } catch (readErr) {
        logger.error('[RulesDeploy] read failed:', readErr.message);
        return res.status(500).json({ error: 'rules_file_missing' });
      }
    }

    try {
      const result = await deployFirestoreRulesFn({
        serviceAccount,
        rulesContent,
        projectId: process.env.FIREBASE_PROJECT_ID || '',
      });
      logAdminAuthEvent(req, 'rules_deploy', 'success');
      logger.log(
        `[RulesDeploy] released ${result.rulesetName} for ${result.project} at ${result.updateTime}`
      );
      return res.json({
        ok: true,
        project: result.project,
        ruleset: result.rulesetName,
        updateTime: result.updateTime,
      });
    } catch (err) {
      logAdminAuthEvent(req, 'rules_deploy', 'failed');
      logger.error(
        '[RulesDeploy] failed:',
        err?.response?.data
          ? JSON.stringify(err.response.data).slice(0, 500)
          : err.message
      );
      const safeCodes = new Set([
        'FIREBASE_CREDENTIALS_MISSING',
        'INVALID_RULES_CONTENT',
        'RULES_TOO_LARGE',
        'RULESET_CREATE_FAILED',
      ]);
      return res.status(502).json({
        error: 'rules_deploy_failed',
        code: safeCodes.has(err.message) ? err.message : 'upstream_error',
      });
    }
  });

  // Start a managed Firestore export into the private storage bucket. Uses the
  // same ops key as rules deployment (RULES_DEPLOY_SECRET or DIGEST_SECRET).
  app.post('/api/ops/backup', apiLimiter, async (req, res) => {
    if (!rulesDeploySecret) {
      return res.status(503).json({ error: 'backup_disabled' });
    }
    if (!safeEqualSecret(req.headers['x-deploy-key'], rulesDeploySecret)) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const serviceAccount = getServiceAccount();
    if (!serviceAccount) {
      return res.status(503).json({ error: 'firebase_credentials_missing' });
    }
    const firestoreDb = getFirestore();
    if (!firestoreDb) {
      return res.status(503).json({ error: 'firestore_unavailable' });
    }

    const statusRef = firestoreDb
      .collection('system_config')
      .doc('firestore_backup');
    try {
      const statusSnap = await statusRef.get();
      const status = statusSnap.exists ? statusSnap.data() || {} : {};
      const skipReason = backupSkipReasonFn(status, now().getTime());
      if (skipReason) {
        return res.json({
          ok: true,
          skipped: true,
          reason: skipReason,
          last: {
            status: status.status || '',
            startedAt: status.startedAt || '',
            completedAt: status.completedAt || '',
            prefix: status.prefix || '',
          },
        });
      }
    } catch (statusErr) {
      logger.warn('[Backup] status read failed:', statusErr.message);
    }

    let started;
    try {
      started = await startFirestoreExportFn({
        serviceAccount,
        bucket: process.env.FIRESTORE_BACKUP_BUCKET || '',
      });
    } catch (err) {
      const detail = err?.response?.data?.error || {};
      logger.error(
        '[Backup] start failed:',
        err?.response?.data
          ? JSON.stringify(err.response.data).slice(0, 500)
          : err.message
      );
      await statusRef
        .set(
          {
            status: 'failed',
            error: 'start_failed',
            failedAt: now().toISOString(),
          },
          { merge: true }
        )
        .catch(() => {});
      return res.status(502).json({
        error: 'backup_start_failed',
        code: String(err.message || '').slice(0, 120),
        googleStatus: String(detail.status || '').slice(0, 80),
        reason: String(detail.message || '').slice(0, 240),
      });
    }

    const { project, bucket, prefix, operation, client } = started;
    await statusRef
      .set(
        {
          status: 'running',
          project,
          bucket,
          prefix,
          operation,
          startedAt: now().toISOString(),
          completedAt: '',
          error: '',
        },
        { merge: true }
      )
      .catch(() => {});

    // Finish in the background; the export itself continues even if this
    // instance is recycled, and a later run can inspect the operation.
    void (async () => {
      try {
        const result = await waitForFirestoreExportFn({ client, operation });
        await statusRef.set(
          {
            status: result.error ? 'failed' : 'completed',
            completedAt: now().toISOString(),
            error: result.error || '',
          },
          { merge: true }
        );
        logger.log(
          `[Backup] export ${operation} finished: ${result.error || 'ok'}`
        );
      } catch (err) {
        logger.error('[Backup] poll failed:', err.message);
        await statusRef
          .set(
            {
              status: 'failed',
              error: 'poll_failed',
              completedAt: now().toISOString(),
            },
            { merge: true }
          )
          .catch(() => {});
      }
    })();

    return res.json({
      ok: true,
      project,
      bucket,
      prefix,
      operation,
      status: 'running',
    });
  });

  app.post('/api/ops/deploy-storage-rules', apiLimiter, async (req, res) => {
    if (!rulesDeploySecret) {
      return res.status(503).json({ error: 'rules_deploy_disabled' });
    }
    if (!safeEqualSecret(req.headers['x-deploy-key'], rulesDeploySecret)) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const serviceAccount = getServiceAccount();
    if (!serviceAccount) {
      return res.status(503).json({ error: 'firebase_credentials_missing' });
    }

    let rulesContent = '';
    if (
      typeof req.body?.storageRules === 'string' &&
      req.body.storageRules.trim()
    ) {
      rulesContent = req.body.storageRules;
    } else {
      try {
        rulesContent = fsImpl.readFileSync(
          pathImpl.resolve(projectRoot, 'storage.rules'),
          'utf8'
        );
      } catch (readErr) {
        logger.error('[StorageRulesDeploy] read failed:', readErr.message);
        return res.status(500).json({ error: 'rules_file_missing' });
      }
    }

    try {
      const result = await deployStorageRulesFn({
        serviceAccount,
        rulesContent,
        projectId: process.env.FIREBASE_PROJECT_ID || '',
        bucket: process.env.FIREBASE_STORAGE_BUCKET || '',
      });
      logAdminAuthEvent(req, 'storage_rules_deploy', 'success');
      logger.log(
        `[StorageRulesDeploy] released ${result.rulesetName} for ${result.bucket}`
      );
      return res.json({
        ok: true,
        project: result.project,
        bucket: result.bucket,
        ruleset: result.rulesetName,
        updateTime: result.updateTime,
      });
    } catch (err) {
      logAdminAuthEvent(req, 'storage_rules_deploy', 'failed');
      logger.error(
        '[StorageRulesDeploy] failed:',
        err?.response?.data
          ? JSON.stringify(err.response.data).slice(0, 500)
          : err.message
      );
      return res.status(502).json({
        error: 'storage_rules_deploy_failed',
        code: String(err.message || '').slice(0, 120),
        googleStatus: String(err?.response?.data?.error?.status || '').slice(
          0,
          80
        ),
        reason: String(err?.response?.data?.error?.message || '').slice(0, 240),
      });
    }
  });

  app.post('/api/ops/enable-ttl', apiLimiter, async (req, res) => {
    if (!rulesDeploySecret) {
      return res.status(503).json({ error: 'ops_disabled' });
    }
    if (!safeEqualSecret(req.headers['x-deploy-key'], rulesDeploySecret)) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const serviceAccount = getServiceAccount();
    if (!serviceAccount) {
      return res.status(503).json({ error: 'firebase_credentials_missing' });
    }
    try {
      const result = await enableFirestoreTtlFn({
        serviceAccount,
        projectId: process.env.FIREBASE_PROJECT_ID || '',
      });
      logAdminAuthEvent(req, 'ttl_enable', 'success');
      const failed = result.results.filter((row) => !row.ok);
      return res.status(failed.length ? 502 : 200).json({
        ok: failed.length === 0,
        ...result,
      });
    } catch (err) {
      logAdminAuthEvent(req, 'ttl_enable', 'failed');
      logger.error('[TTL] failed:', err.message);
      return res.status(502).json({
        error: 'ttl_enable_failed',
        code: String(err.message || '').slice(0, 120),
      });
    }
  });
}
