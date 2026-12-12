# Livocal — Ops Runbook (health, load, backup)

**Updated:** 2026-12-13

## 1. Relay health alert

Workflow: `.github/workflows/health-alert.yml`  
Runs every 10 minutes (and on demand).

- Probes `https://livocal.app/health`.
- Opens/updates a GitHub issue labeled `health-alert` if HTTP ≠ 200 or `status ≠ ok`.
- Closes the issue automatically when the probe recovers.
- Does **not** alert on `geminiProbe=1008`; that is an owner billing item.

Manual check:

```bash
curl -fsS https://livocal.app/health | jq '{commit,status,geminiProbe}'
```

## 2. Load test

Script: `backend/scripts/loadtest_health.js`  
Public endpoints only; no AI credits or accounts.

```bash
cd backend
LOADTEST_ROUNDS=5 LOADTEST_CONCURRENCY=20 LOADTEST_P95_MS=2500 \
  node scripts/loadtest_health.js
```

Last local run (2026-12-13):

```json
{
  "requests": 100,
  "statuses": {"200": 100},
  "latencyMs": {"p50": 96, "p95": 509, "p99": 643},
  "failures": 0
}
```

Default gate is `p95 ≤ 1500 ms` and `failures = 0`.  
Render free cold starts can exceed this; run against the paid instance before launch.

## 3. Error alerting

- Relay error webhook: `ERROR_WEBHOOK_URL` (Render env).
- `/api/ops/health-detail` is private (`RULES_DEPLOY_SECRET`).
- Admin audit/support inbox: `/admin/support`, `/admin/security`.

## 4. Firestore backup restore drill

**Blocked by owner billing on `livocal24`.** When billing is enabled:

1. Confirm the latest scheduled **Firestore backup** run is green.
2. Create/choose a **staging** Firebase project (never restore over production).
3. Import the latest export into staging:
   ```bash
   gcloud firestore import gs://livocal24.firebasestorage.app/<export-prefix> \
     --project=<staging-project> --async
   ```
4. Point a staging relay at the staging project service account.
5. Smoke-test: profile, chat message, invoice, booking, wallet.
6. Record restore time and any missing collections in this doc.
7. Do not delete the production export until the drill is signed off.

## 5. Rollback

- Client: previous APK from `Livocal-APKs`.
- Relay: Render deploy history → redeploy previous commit.
- Rules/indexes: previous `firestore.rules` / `firestore.indexes.json` via CI.
- Do not roll back the client ahead of the server for call-billing changes;
  deploy the server first.
