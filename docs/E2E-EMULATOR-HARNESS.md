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

### 2. Billing logic (unit-level)

`npm run test:reconcile` covers:

- connectedAt clamp
- expected minutes
- “no ledger row → no charge”
- minutes-not-rows aggregation
- deterministic final record id

The HTTP call-end path is still covered by source checks, not a full emulator
HTTP test. That is the next step.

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

1. Extract the call-end reconciliation into a testable service and run it
   against the Firestore emulator with seeded wallet/call/ledger docs.
2. Add a small HTTP harness for auth → call → wallet → call-end.
3. Optional Flutter integration test with `USE_EMULATORS=true` on a device.
