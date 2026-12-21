# Livocal — Ops Runbook (health, load, backup)

**Updated:** 2026-12-21

## 1. Relay health alert

Workflow: `.github/workflows/health-alert.yml`  
Runs every 10 minutes (and on demand).

- Probes `https://livocal.app/health`.
- Reads `translationProbe.state` (plus `translationProbe.provider` in the issue body) from `/health`.
- Opens/updates a GitHub issue labeled `health-alert` if HTTP ≠ 200 or `status ≠ ok`.
- Closes the issue automatically when the probe recovers.
- Does **not** alert on `translationProbe.state=closed` with code `1008`; that is an owner billing item on the Gemini Google Cloud project.

Manual check:

```bash
curl -fsS https://livocal.app/health | jq '{commit,status,translationProbe}'
```

`translationProbe.provider` is the active provider (`gemini`, `palabra` or `soniox`, or `null` when none is configured). Before the first probe starts (boot probe runs after ~3 s), `/health` reports `{ state: 'disabled' }` with no provider or timestamp. While a probe is in flight it reports `{ provider, state: 'running', at }`. Gemini finishes as `ready`, `closed` (with `code`/`reason`), `timeout`, `error`, `disabled` (`GEMINI_BOOT_PROBE=false`) or `no_key`; Palabra and Soniox finish as `configured` or `no_key` without a billed upstream handshake.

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
- `/api/ops/health-detail` is private (`x-deploy-key: RULES_DEPLOY_SECRET`). It reports `hasTurn` and a `translation` block (`active`, `source`, `probe`, and `providers: [{ id, configured, supportedCount, notes }]`); `translation.probe` mirrors `/health` `translationProbe` (including `running`/initial `disabled`) and `translation.source` is `admin`, `env`, `env_fallback`, `fallback`, or `none`.
- Runtime provider switch: admin dashboard **Translation Provider** (`/admin/translation-provider`, admin TOTP session required). Selecting Palabra requires the owner to add `PALABRA_API_KEY` in Render (secret, `sync: false`); selecting Soniox requires `SONIOX_API_KEY` (secret, `sync: false`). Saving applies to new calls and re-runs the boot probe; **Use environment default** resets the override to `TRANSLATION_PROVIDER` (default `gemini`) and also re-runs the probe. The admin page shows the current probe state. Palabra and Soniox report `configured`/`no_key` without opening a billed upstream session (the shared probe state is `running` while a probe resolves). If Palabra or Soniox becomes the active provider, update the Google Play Console Data Safety declaration per `docs/DATA_SAFETY.md`. New calls read the stored provider fresh and per-call provider pins are shared in the admin-only `call_provider_pins` collection, so provider switches and pins stay consistent across relay instances; pins are cleared on call end and expired pins are swept every 10 minutes.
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
