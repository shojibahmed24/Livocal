# Livocal — E2E / Emulator Harness

**Updated:** 2026-12-13

## What runs

### 1. Firestore rules emulator (implemented)

Command (from `backend/`):

```bash
npm run test:rules:emulator
```

This starts the local Firestore emulator (`demo-livocal`) and evaluates the real
`firestore.rules` against seeded data. It does **not** touch production and
does not need a real Firebase project.

Covered:

- own user doc read; anonymous read denied
- `isAdmin` / `phone` profile update denied
- wallet read by owner; client wallet write denied
- chat message create by sender; recipient read; third party denied
- call doc create by caller; callee read; third party denied
- report create allowed; report read denied
- 24-hour status read expiry
- delete-for-everyone canonical tombstone, rewrite denied, un-delete denied
- password reset token read denied

### 2. Billing reconciliation (implemented)

`npm run test:emulator` also runs `test_call_end_emulator.js` against the
Firestore emulator:

- 65-second translated call with one heartbeat → 2 minutes, wallet 5→4
- no ledger row (unanswered/fallback) → 0 charge
- untranslated call → 0 charge
- callee call-end → no caller charge
- repeated call-end → no double charge
- finalized summary is immutable and preserves duration/minutes

The reconciliation logic lives in
`backend/services/billing/reconcile_call.js`; the HTTP route delegates to it.

`npm run test:reconcile` still covers the pure helpers.

### 3. HTTP call-end harness (implemented)

`npm run test:emulator` also starts the relay in emulator mode, signs in a test
user through the Auth emulator, and calls the real
`POST /api/wallet/call-end` endpoint:

- 65-second call → `finalBilledMinutes: 2`
- wallet 5 → 4
- replay → still 4 (no double charge)
- server process is killed after the run

The relay only uses emulator mode when `FIRESTORE_EMULATOR_HOST` or
`FIREBASE_AUTH_EMULATOR_HOST` is set; production still requires the service
account.

### 3. What is not covered

- real WebRTC audio / TURN / echo
- Gemini translation (needs API billing)
- FCM / CallKit
- Play Billing
- Render cold start
- Android UI / TalkBack / large text

These need real devices, a signed Play build, or owner billing.

## CI

The backend job installs Java 17, runs `npm ci`, then
`npm run test:rules:emulator`. The emulator downloads once per job and is
cleared after the command.

## Next steps

1. Optional Flutter integration test with `USE_EMULATORS=true` on a device.
2. Accessibility device pass (TalkBack, 200% text) on a real phone.
3. Play-signed release and owner billing checks.
