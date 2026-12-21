# Livocal — Phase 3 Release Runbook

**Updated:** 2026-12-21

**Branches ready:** `fix/phase-1-security-ux`, `fix/phase-2-release-quality`  
**Not pushed yet.** This runbook lists the exact owner inputs and verification steps.

---

## 0. Current blockers (verified 2026-12-11)

| Blocker | Evidence | Owner action |
|---|---|---|
| Gemini API `1008` | `https://livocal.app/health` → `translationProbe.provider=gemini`, `translationProbe.state=closed`, `code=1008` | Enable billing / free tier for the Gemini key's Google Cloud project (`livocal24`) |
| Firestore backup failing | `firestore-backup.yml` latest runs `failure` (486..., 483..., 480...) because billing is disabled | Enable billing on `livocal24` |
| Release signing missing | `android/key.properties` MISSING; upload keystore MISSING | Provide the Livocal upload keystore + passwords (never commit/share in chat) |
| B phone offline | `adb devices` empty | Connect the Realme `+8801764277289` for the A↔B test |
| Play policy decision | Manual bKash/Nagad/crypto minute sales still in the Android app | Decide: Play Billing only, or web/eligible-region manual top-up |
| iOS decision | iOS 11 target, no PushKit/CallKit, no macOS CI | Launch Android first, or fund the iOS work |

The app can be code-complete but **cannot be called release-complete** until these are resolved.

---

## 1. Push / deploy Phase 1 + 2

Only after explicit owner approval:

```bash
git checkout fix/phase-2-release-quality
git push origin fix/phase-2-release-quality
# CI (flutter_ci.yml) runs analyze, tests, backend checks.
```

Then merge to `main` (or open a PR) so Render + rules workflows deploy:

```bash
git checkout main
git merge --ff-only fix/phase-2-release-quality
git push origin main
```

Verify:
- `GET https://livocal.app/health` commit = new HEAD
- `GET https://livocal.app/manifest.webmanifest` → `start_url: "/"`
- `GET https://livocal.app/sw.js` → 200
- Firestore rules/indexes deploy successful
- App Check still off until the Play-signed release exists

Do **not** push `main` until the owner approves the deploy.

---

## 2. Gemini billing (owner)

1. Open Google Cloud Console for the project that owns the Gemini API key (`livocal24`).
2. Enable billing / upgrade the Gemini API plan.
3. Confirm the key is allowed to use `models/gemini-4-live-translate` and the text model.
4. Wait for the relay boot probe (or restart the Render service).
5. Verify:

```bash
curl https://livocal.app/health
# expect translationProbe.provider = "gemini" and translationProbe.state = "ready"
# (while billing is blocked expect state = "closed" with code = 1008)
```

6. Make one short translated call; confirm `call_billing_records` gets a row and the wallet deducts only on a metered translated call.
7. Check the private monitor (header `x-deploy-key: $RULES_DEPLOY_SECRET`) at `/api/ops/health-detail`: the `translation` block reports `active`, `source`, `probe` (`translation.probe`, the same snapshot as `/health` `translationProbe`) and `providers: [{ id, configured, supportedCount, notes }]`.

### 2b. Optional Palabra.ai provider switch (owner)

The default realtime voice provider is Gemini (`TRANSLATION_PROVIDER=gemini` fallback). Palabra.ai is available as an admin-selectable alternative:

1. Owner adds `PALABRA_API_KEY` in Render (Environment → `sync: false`) and redeploys/restarts.
2. Admin signs in with TOTP and opens **Translation Provider** (`/admin/translation-provider`); Palabra becomes selectable once configured. Saving applies to new calls (active calls keep their pinned provider) and re-runs the boot probe; **Use environment default** resets the override and also re-runs the boot probe.
3. Verify `/health` shows `translationProbe.provider = "palabra"` and `translationProbe.state = "configured"` once the probe completes (it is briefly `running` right after save/reset), and `/api/ops/health-detail.translation.active = "palabra"` (source `admin`, with `translation.probe` matching `/health`). Palabra reports `configured`/`no_key` without a billed handshake.
4. Palabra supports 47/76 app languages, has no Bangla target (bn pairs stay direct voice with the coming-soon notice), and allows 10 concurrent streams/account (~5 two-way calls). Gemini remains required for text translation and call summaries.
5. **Before rollout**, owner updates the Google Play Console Data Safety declaration per `docs/DATA_SAFETY.md`; switch back to Gemini (or reset) if Palabra needs to be disabled quickly.

### 2c. Optional Soniox.ai provider switch (owner)

The default realtime voice provider is Gemini (`TRANSLATION_PROVIDER=gemini` fallback). Soniox.ai is available as a third admin-selectable provider alongside Palabra.ai:

1. Owner adds `SONIOX_API_KEY` in Render (Environment → `sync: false`) and redeploys/restarts. Optional overrides: `SONIOX_STT_MODEL`, `SONIOX_TTS_MODEL`, `SONIOX_VOICE`, `SONIOX_STT_URL`, `SONIOX_TTS_URL`, `SONIOX_ENDPOINT_LATENCY_LEVEL`, `SONIOX_ENDPOINT_SENSITIVITY`, `SONIOX_MAX_ENDPOINT_DELAY_MS`; defaults are `stt-rt-v6`, `tts-rt-v2`, `Adrian` and endpoint profile level 2, sensitivity 0.3, max delay 1500 ms.
2. Admin signs in with TOTP and opens **Translation Provider** (`/admin/translation-provider`); Soniox becomes selectable once configured. Saving applies to new calls (active calls keep their pinned provider) and re-runs the boot probe; **Use environment default** resets the override and also re-runs the boot probe.
3. Verify `/health` shows `translationProbe.provider = "soniox"` and `translationProbe.state = "configured"` once the probe completes (it is briefly `running` right after save/reset), and `/api/ops/health-detail.translation.active = "soniox"` (source `admin`, with `translation.probe` matching `/health`). Soniox reports `configured`/`no_key` without a billed handshake.
4. Soniox supports 58/76 app languages, including Bangla as both source and target; `zh-TW`/`pa` stay direct voice with the coming-soon notice. It runs a two-stage STT + translation → TTS pipeline (higher latency than Gemini), is still pending live-key verification, and has an indicative cost of ~$0.88/hr per direction / ~$1.76/hr two-way. Gemini remains required for text translation and call summaries.
5. **Before rollout**, owner updates the Google Play Console Data Safety declaration per `docs/DATA_SAFETY.md`; switch back to Gemini (or reset) if Soniox needs to be disabled quickly.

---

## 3. Firestore backup (owner)

1. Enable billing on `livocal24` (same project usually fixes both backup and Gemini).
2. Manually run **Actions → Firestore backup → Run workflow**.
3. Confirm success and an object in `livocal24.firebasestorage.app`.
4. Keep the daily schedule.

---

## 4. Release signing (owner)

Never put the keystore or passwords in the repo, chat, or docs.

1. Provide the existing Livocal upload keystore (`.jks`) and its alias/passwords.
2. Create `android/key.properties` locally:

```properties
storePassword=...
keyPassword=...
keyAlias=...
storeFile=C:/secure/livocal-upload.jks
```

3. Bump the build number in `pubspec.yaml` (`version: 0.1.1+N`).
4. Build:

```bash
flutter build appbundle --release
flutter build apk --release
```

5. Upload the AAB to Play internal testing; register the Play App Signing SHA-256 in:
   - Firebase Android app fingerprints,
   - `ANDROID_CERT_SHA256` on Render (for App Links).
6. Install the **Play-distributed** build (not a sideload) for App Check.

The Gradle build intentionally fails release builds without `key.properties`.

---

## 5. App Check enforcement (after Play internal testing)

1. Confirm Play Integrity registration in Firebase App Check.
2. Smoke-test wallet, contacts match, translate, AI summary on the Play build.
3. Set on Render:

```text
APP_CHECK_ENFORCE=true
```

4. Deploy, then verify `/api/ops/health-detail` shows `appCheckEnforced: true` and the `translation` block (`active`, `source`, `probe`, `providers[]`) (private monitor key required).
5. Smoke-test the protected paths. Roll back with `APP_CHECK_ENFORCE=false` if old clients break.

---

## 6. Two-phone live test (owner + B phone)

Install the same build on A and B, with B online.

| Case | Expected |
|---|---|
| bn ↔ en translated call | Both hear the other language; `translationProbe.provider=gemini`, `translationProbe.state=ready`; minutes deduct only on caller. (If Palabra is active, bn pairs stay direct voice with the coming-soon notice and cost 0. If Soniox is active, bn works as source/target and `translationProbe.state=configured`.) |
| Same language family (bn/bn-IN) | Direct WebRTC, no AI translation, free |
| Unsupported (`as`, `or`, `ps`, `yo` on Gemini; any Palabra-unsupported pair such as bn on Palabra; Soniox `zh-TW`/`pa` and other unmapped codes) | Direct voice + coming-soon/direct-voice notice, no charge |
| Unanswered cross-language call | **0 minutes deducted** (Phase 1 fix) |
| Provider-down fallback | Direct voice, **0 minutes deducted** (Phase 1 fix) |
| 65-second translated call | 2 metered minutes total |
| Hang up / reconnect | No double charge; summary matches ledger |
| TURN / mobile data | Call connects on 4G/5G; check echo/latency |
| 2FA reset | OTP → TOTP → set new password works |
| Change number / delete | Requires password or authenticator code |

---

## 7. Play policy decision (owner)

Manual bKash/Nagad/Binance/USDT top-ups are advertised in the Android app
(`minute_recharge_sheet.dart`, `pricing_page.js`). Google Play generally requires
Play Billing for in-app digital credits. Before submission choose one:

- **A. Play Billing only** in the Android build; move manual top-up to web/eligible regions.
- **B. Remove manual top-up** from Android until an eligible alternative-billing program applies.

User-to-user P2P payments are a separate flow and must stay clearly non-purchasable.

---

## 8. iOS decision (owner)

Current iOS state: deployment target 11.0, no PushKit/CallKit native setup, no macOS CI.
Either:

- **Android first:** remove iOS release claims, keep the folder for later; or
- **iOS launch:** fund iOS 13+ migration, PushKit/CallKit/APNs, Mac build + App Store review.

---

## 9. Definition of release-complete

- [ ] Phase 1 + 2 merged and deployed
- [ ] `/health` `translationProbe` ready/configured for the active provider (`translationProbe.state`, `.provider`)
- [ ] Firestore backup green
- [ ] Play-signed AAB uploaded; App Links SHA registered
- [ ] App Check enforced
- [ ] Two-phone test matrix green
- [ ] Play policy decision implemented
- [ ] iOS scope documented
- [ ] Data Safety form matches `docs/DATA_SAFETY.md` (updated if Palabra or Soniox is active)
