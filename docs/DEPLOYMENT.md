# Livocal Deployment Checklist

This is the minimum sequence to take the current branch live. It covers the
relay, Firebase rules and the app build. Do not skip the `/health` checks.

## 1. Relay (Render)

Service: `livocal-relay` (root directory `backend`).

Set these Environment variables (Render Dashboard → Environment):

| Key | Required | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | **yes** | Google AI Studio key. Never commit it. Also powers text translation and AI summaries. |
| `GEMINI_LIVE_MODEL` | alignment only | Informational: the relay currently pins `DEFAULT_MODEL` (`models/gemini-4-live-translate`) and ignores this env value; keep it aligned in Render. |
| `GEMINI_TEXT_MODEL` | yes | Default `gemini-3.5-flash` for chat translation, call summaries and proposals. |
| `TRANSLATION_PROVIDER` | default | Environment default/fallback for the realtime voice provider (`gemini` default; `palabra` or `soniox` when configured). Admin override at `/admin/translation-provider` wins. |
| `PALABRA_API_KEY` | optional | Owner action: set to enable selecting Palabra.ai from the admin provider switch. Leave unset to keep it unselectable. Never commit it. |
| `PALABRA_WS_URL` | optional | Default `wss://streaming.palabra.ai/streaming-api`; override only for testing. |
| `SONIOX_API_KEY` | optional | Owner action: set to enable selecting Soniox.ai from the admin provider switch. Leave unset to keep it unselectable. Never commit it. |
| `SONIOX_STT_URL` / `SONIOX_TTS_URL` | optional | Defaults `wss://stt-rt.soniox.com/transcribe-websocket` and `wss://tts-rt.soniox.com/tts-websocket`; override only for testing. |
| `SONIOX_STT_MODEL` / `SONIOX_TTS_MODEL` / `SONIOX_VOICE` | optional | Defaults `stt-rt-v6`, `tts-rt-v2`, `Adrian`. |
| `SONIOX_ENDPOINT_LATENCY_LEVEL` / `SONIOX_ENDPOINT_SENSITIVITY` / `SONIOX_MAX_ENDPOINT_DELAY_MS` | optional | Recommended low-latency defaults `2`, `0.3`, `1500` ms. Valid ranges: level `0-3`, sensitivity `-1..1`, max delay `500-3000` ms; invalid values fall back to defaults. |
| `GEMINI_BOOT_PROBE` | optional | Default `true`. Set `false` to skip the Gemini boot handshake probe (`translationProbe.state: "disabled"`). |
| `FIREBASE_SERVICE_ACCOUNT` | **yes** | Service-account JSON as a single-line string. |
| `FIREBASE_STORAGE_BUCKET` | yes | `livocal24.firebasestorage.app` (or your project's bucket). |
| `ADMIN_SECRET` | **yes** | 16+ characters; server refuses to start without it. |
| `TURN_URL` | recommended | Comma-separated TURN URLs. |
| `TURN_SECRET` | recommended | Coturn static-auth secret for ephemeral credentials. |
| `SUPER_ADMIN_UID` | optional | Firebase UID allowed to use admin APIs. |

After redeploy, verify:

```bash
curl https://livocal-relay.onrender.com/health
```

Expected:

```json
{
  "status": "ok",
  "service": "Livocal Live Relay Gateway",
  "uptime": 42,
  "commit": "abc12345",
  "translationProbe": {
    "provider": "gemini",
    "state": "ready",
    "at": "2026-12-20T10:00:00.000Z"
  },
  "timestamp": "2026-12-20T10:00:00.000Z"
}
```

- `translationProbe.provider` is the active provider id (`gemini`, `palabra` or `soniox`), or `null` when none is configured.
- Before the first probe starts (boot probe runs after ~3 s), `/health` reports the initial `{ "state": "disabled" }` without `provider`/`at`. While any probe is in flight it reports `{ provider, state: "running", at }`.
- Gemini finishes as `ready`, `closed` (with `code`/`reason`), `timeout`, `error`, `disabled` (`GEMINI_BOOT_PROBE=false`) or `no_key`; Palabra and Soniox finish as `configured` or `no_key` without opening a billed upstream session.
- `state: "no_key"` with `provider: null` → no provider key is configured; calls continue on direct voice and emit `TRANSLATION_UNAVAILABLE` (no minutes deducted). Add `GEMINI_API_KEY` (and/or `PALABRA_API_KEY`, `SONIOX_API_KEY`) or check the admin override.
- A Gemini `closed` state with close code `1008` is an owner billing item on the Google Cloud project; do not treat it as a relay outage.
- `/health` stays public-safe and does not expose keys, models or config booleans. Check TURN and registry details via the private monitor endpoint with `RULES_DEPLOY_SECRET`:
  ```bash
  curl -H "x-deploy-key: $RULES_DEPLOY_SECRET" \
    https://livocal-relay.onrender.com/api/ops/health-detail
  ```
  Expect `hasTurn: true` and a `translation` block:
  ```json
  {
    "translation": {
      "active": "gemini",
      "source": "env",
      "probe": {
        "provider": "gemini",
        "state": "ready",
        "at": "2026-12-20T10:00:00.000Z"
      },
      "providers": [
        { "id": "gemini", "configured": true, "supportedCount": 72, "notes": "..." },
        { "id": "palabra", "configured": false, "supportedCount": 47, "notes": "..." },
        { "id": "soniox", "configured": false, "supportedCount": 58, "notes": "..." }
      ]
    }
  }
  ```
  `translation.probe` mirrors `/health` `translationProbe` (it may be `running` briefly after save/reset, or the initial `disabled` before the first probe). `hasTurn:false` → calls may fail on symmetric NAT / mobile data. Use `/api/ops/health-detail` for TURN and translation configuration details; `/health` exposes only the public-safe fields shown above.
- `uptime` just after deploy is small; the app now warms the relay at startup.

### Switching providers (owner)

1. Optional: set `PALABRA_API_KEY` and/or `SONIOX_API_KEY` in Render (Environment → sync:false secret) and redeploy/restart so Palabra / Soniox show as configured. Optional Soniox model/voice/URL/endpoint tuning envs are listed in the table above.
2. Sign in to the admin dashboard with admin TOTP, open **Translation Provider** (`/admin/translation-provider`), and select the configured provider. Saving writes `system_config/realtime_translation_provider`, applies to new calls, and re-runs the boot probe; active calls keep their pinned provider. The page shows the current probe state.
3. **Use environment default** resets the override to `TRANSLATION_PROVIDER` and also re-runs the boot probe.
4. Palabra supports 47 of 76 app languages (no Bangla target) and 10 concurrent streams/account. Soniox supports 58 of 76 app languages (Bangla source+target; `zh-TW`/`pa` excluded), uses a two-stage STT + translation → TTS pipeline, and is still pending live-key verification. Before making Palabra or Soniox the production active provider, update the Google Play Console Data Safety declaration per `docs/DATA_SAFETY.md`.

## 2. Firebase rules

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage:rules
```

Deploying rules is required for:

- transcript 24-hour TTL (`firestore.indexes.json`),
- immutable message identity/content and receipt-only updates,
- account-deletion-compatible rules.

## 3. App build

Normal build:

```bash
flutter build apk --release \
  --dart-define=RELAY_URL=https://livocal-relay.onrender.com
```

With App Check (after registering Play Integrity / DeviceCheck in the Firebase
Console and enabling enforcement):

```bash
flutter build apk --release \
  --dart-define=RELAY_URL=https://livocal-relay.onrender.com \
  --dart-define=ENABLE_APP_CHECK=true
```

Debug/QA builds leave App Check off by default.

## 4. Two-device smoke test

Use two Android phones (or one phone + emulator) with two different accounts:

1. Same language (bn↔bn): call connects, audio is direct P2P, no minutes used.
2. Different languages (bn↔en): translated audio is heard on both sides;
   wallet shows 1 minute deducted for the caller.
3. Hang up: call history entry appears, transcript entries are gone from
   Firestore, billing summary is written.
4. Kill the app on the callee, call again: incoming call screen appears
   (Android). On iOS this still depends on PushKit work not yet done.
5. Airplane mode mid-call: app shows reconnecting/poor-network state and
   recovers or ends cleanly.
6. Account deletion: Settings → Account → Delete my account. Confirm that
   `users/{uid}` (including `wallet`), `chats/{uid}`, calls, statuses and
   storage objects are gone and the Auth user is removed.

## 5. Known platform limits

- iOS incoming calls while the app is terminated need PushKit VoIP push; the
  current FCM + CallKit path is reliable only while the app is alive/background.
- Render free instances cold-start; the app warms `/health` at launch and the
  live WS timeout is 15 seconds, but a paid instance is the durable fix. The
  `Relay keepalive` GitHub workflow pings every 10 minutes as a stopgap.
- Provider-setting cache (30 s) and per-call provider pins are in-memory per
  relay process; run a single Render instance. Scaling to multiple instances
  requires a shared provider-setting store and a persisted provider field on
  the call document (see `docs/TRANSLATION-PROVIDERS.md`).
- Public TURN fallback was removed; configure `TURN_URL`/`TURN_SECRET`.

## 6. App Check enforcement

The relay accepts an optional `X-Firebase-AppCheck` header on client endpoints
(including `/api/translation/capabilities`, `/api/translate`,
`/api/contacts/match`, `/api/voice-preview` and the client wallet routes) and an
`appCheckToken` field in the live-call WebSocket setup.

- `APP_CHECK_ENFORCE=false` (default): tokens are ignored, nothing breaks.
- `APP_CHECK_ENFORCE=true`: those routes reject requests without a valid
  Firebase App Check token (`401 APP_CHECK_REQUIRED`), and the WS closes with
  `4403`.

Rollout order: deploy this build, install the new APK on your test devices,
confirm calls/translation still work, then set `APP_CHECK_ENFORCE=true` and
enable enforcement for Firestore/Storage/Auth in the Firebase console.
`/health` reports `appCheckEnforced`.

## 7. Phone-number privacy migration (one-time)

`users/{uid}` used to store the account phone number, which any authenticated
user could read by uid. New builds write `User.toPublicMap()` (no phone), and
`firestore.rules` rejects `phone` on create and on update.

Existing documents still carry the field. After deploying the relay, run once
(preview first):

```
curl -X POST https://livocal-relay.onrender.com/api/admin/scrub-user-phones \
  -H "x-admin-secret: $ADMIN_SECRET" -H "Content-Type: application/json" \
  -d '{"dryRun": true}'
```

Then repeat with `{}` to delete the field. The endpoint is idempotent.

Note: builds older than this change still send `phone` on register/update, so
registration from an old APK will be rejected by the new rules. Install the
current APK on every test device before deploying rules.

## 8. Release build hardening

Use the release script instead of a bare `flutter build`:

```
pwsh tool/build_release.ps1            # app bundle (Play)
pwsh tool/build_release.ps1 -Target apk
```

It passes `--obfuscate --split-debug-info` and sets `RELAY_URL`, then prints the
symbol folder. Keep the symbol folder private and use it to de-obfuscate
Crashlytics traces with `flutter symbolize`.

Checklist:
- `android/key.properties` + upload keystore exist (release builds refuse to
  fall back to debug signing).
- Play App Signing enabled before the first upload.
- Crashlytics collection on (already enabled for non-debug builds in main.dart).
- Screenshot protection: OTP and chat screens call `ScreenSecurity.enable()`,
  which sets Android `FLAG_SECURE`.

Not covered yet: root/emulator detection and certificate pinning. Both are
optional hardening; evaluate after the first production release.
