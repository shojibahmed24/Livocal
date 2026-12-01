# App Check release checklist (Play Integrity)

The app already activates Play Integrity in release builds and the relay already
has an opt-in enforcement switch. This checklist is the console / release part.

## 1. Prerequisites

- [ ] Release keystore exists (`android/key.properties` + `.jks`); never commit it.
- [ ] `applicationId` is `com.livocal.app`.
- [ ] A release AAB has been uploaded to Play Console → Internal testing.
- [ ] Play Console → App integrity → App signing key SHA-256 copied.

## 2. Firebase

- [ ] Project Settings → Your apps → Android `com.livocal.app`
      → add upload-key and Play-app-signing SHA-256 fingerprints.
- [ ] Google Cloud project (`livocal24`) has **Play Integrity API** enabled.
- [ ] Firebase Console → App Check → Apps → Android → **Play Integrity** → Register.
- [ ] For debug builds only: register the debug token shown in logcat under
      App Check → Manage debug tokens.

## 3. Verify before enforcing

1. Install the release build **from the Play internal-testing link** (not a
   sideloaded APK; Play Integrity trusts Play-distributed builds).
2. Open the app and use:
   - wallet balance / deposit info
   - contacts match
   - a translated call minute
   - AI summary or proposal
3. Firebase Console → App Check → Play Integrity → Metrics must show verified
   requests.

## 4. Enforce

Render → Environment:

```
APP_CHECK_ENFORCE=true
```

Deploy, then confirm `GET /health` shows `"appCheckEnforced": true`.

Smoke-test the protected paths:

- `/api/presence/ping`
- `/api/translate`
- `/api/contacts/match`
- `/api/wallet/*`
- `/api/ai/summary`, `/api/ai/proposal`
- `/api/call/summary`, `/api/call/review`
- `/api/media/image`, `/api/media/file`, `/api/files/upload`
- `/api/profile/username`, `/api/share/invoice`, `/api/share/proposal`

## 5. Rollback

Set `APP_CHECK_ENFORCE=false` (or remove it) and redeploy. Old app versions that
do not send an App Check token would otherwise receive `401 APP_CHECK_REQUIRED`
on the protected endpoints.

## Notes

- Admin endpoints are intentionally excluded from App Check; they use the admin
  session / TOTP.
- The buyer web portal does not use App Check; its routes are not in the
  protected app-API set.
- App Check is abuse protection, not authentication. Firebase ID-token checks
  still run.
