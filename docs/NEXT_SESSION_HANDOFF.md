# Next Session Handoff — 2026-12-25

Read this first, then `docs/audit-remediation-2026-12-23.md` and `git log --oneline -25`.

## Workspace / Git

- Repo: `H:\dev\livocal-freelancer`
- Active branch: `refactor/p3-modularization` (tracks `origin/refactor/p3-modularization`)
- Latest application commit at handoff: admin UI route extraction (see `git log -1`), on top of `f891137` (`chore(dev): add portable Windows toolchain setup and handoff`) and `f0d87a1` (`refactor(p3): extract public booking routes`, CI run `51653671855` green for Flutter Analyze & Test, Backend Syntax Check, Android Debug Build). CI for `f891137` (run `51664464219`) was triggered; check Actions for its final state, and the admin UI commit triggers the next run.
- Base audit branch before P3: `fix/full-audit-remediation` (through `bd40795`).
- GitHub access is fixed: active account `shojbahmed330` now has collaborator `write` permission on `shojibahmed24/Livocal`; pushes work.
- Do not merge/release/deploy without explicit user approval.
- Untracked local planning file (keep, do not delete): `docs/superpowers/plans/2026-12-23-full-audit-remediation.md`
- `backend/.env` contains local secrets and is intentionally untracked/ignored; never print/copy its contents into reports or commits. It lives on H: and survives a C: reinstall.

## Windows C: reinstall preparation (user will reinstall Windows on C:)

Everything needed to rebuild the project is now on non-C drives. Chosen drive: **G:** for the toolchain/caches (Flutter, JDK, Android SDK and Gradle were already on G:).

Already on G: before this handoff:
- Flutter SDK: `G:\src\flutter` (Flutter 3.47.7, Dart 3.13.5)
- JDK 17: `G:\src\jdk-17`
- Android SDK: `G:\Android\Sdk` (platforms 30–37, build-tools 33–36, NDK 27/28, platform-tools, cmake, licenses)
- Gradle user home/cache: `G:\.gradle` (includes Gradle wrapper 9.4.1 and `gradle.properties` with `org.gradle.java.home=G:/src/jdk-17`)

Copied/reused outside C::
- `G:\livocal-env\pub-cache-livocal` — selected 278 hosted package versions needed by `pubspec.lock`/`.dart_tool/package_config.json` (0.39 GB) plus `hosted-hashes`; created from `C:\Users\rajsh\AppData\Local\Pub\Cache`. `flutter pub get --offline` succeeded against it; `.dart_tool/package_config.json` and `.flutter-plugins-dependencies` now point to G:. `pub-cache-livocal.tar` (439 MB) is kept as an offline backup; `pub-cache.partial-old` (if still present) is an unused partial full-cache copy safe to delete.
- `G:\livocal-env\gh\gh.exe` — standalone GitHub CLI copied from C (auth tokens not copied; re-login after reinstall).
- `G:\livocal-env\android-home` — debug.keystore/adb keys/analytics copied from `C:\Users\rajsh\.android` (old AVD images not copied; builds do not need them). The debug keystore preserves the fingerprint used for debug App Links (`ANDROID_CERT_SHA256` default).
- `G:\livocal-env\npm-cache` — empty cache directory (backend dependencies already live in `H:\dev\livocal-freelancer\backend\node_modules`; no need to re-download npm cache for project open/build).
- Node and Git portable copies are shared at `H:\FormPilotTools` (already outside C:, verified `node v26.13.0`, `npm`, `git 2.53.0`); scripts reuse them rather than duplicating 500 MB on the slow HDD.
- Global npm packages from `C:\Users\rajsh\AppData\Roaming\npm` (except optional `gh.exe` above) were not copied; they are not required by the project. Node/Git/Flutter/JDK/Android/Gradle/`gh` ARE available outside C:.

Project-local setup on H: (persists across C: wipe; some are ignored local files):
- `android/local.properties`: `sdk.dir=G:\\Android\\Sdk`, `flutter.sdk=G:\\src\\flutter`
- `android/gradlew.bat` (ignored generated wrapper): fallback sets `GRADLE_USER_HOME=G:\.gradle` and `JAVA_HOME=G:\src\jdk-17` when env vars are unset.
- `.dart_tool/package_config.json` and `.flutter-plugins-dependencies` are regenerated after copy with `PUB_CACHE=G:\livocal-env\pub-cache-livocal` so package URIs point to G:.
- Root scripts added: `livocal-env.ps1` and `livocal-env.cmd` (dot-source/call after reinstall to set PATH/env for Flutter, Node, JDK, Android, Gradle, pub cache and npm).

After fresh Windows install, open PowerShell in the repo and run:
```powershell
. .\livocal-env.ps1
flutter pub get --offline
flutter analyze --no-fatal-infos
flutter test
flutter build apk --debug
```
and for backend:
```powershell
cd backend
# node_modules already exists on H:; npm cache was not needed for this project.
# If node_modules is ever missing, run `npm ci` online (requires network).
node --check server.js
# all non-emulator backend suites loop (see below)
```
`call livocal-env.cmd` does the same for `cmd.exe`.

Notes:
- `C:\secure\livocal-upload.jks` does NOT exist and `android/key.properties` does not exist. There is no production signing keystore on C: to migrate; release signing still needs the user's secure secret provisioning.
- Git/gh authentication tokens are on C: and intentionally were not exported; re-run `gh auth login` / configure git identity after reinstall.
- Stale ignored iOS generated files with old `C:\src\flutter` / `C:\dev\livocal-freelancer` paths (`ios/Flutter/Generated.xcconfig`, `flutter_export_environment.sh`) are generated artifacts; regenerate on macOS (`flutter pub get`, `pod install`) as usual.
- Old C: descriptive paths remain only in historical docs/logs (e.g. `docs/audit-remediation-2026-12-23.md` APK paths, `.superpowers` logs, `backend/hs_err_*.log`); they are not build/runtime dependencies.

## CI fixes already completed

1. Flutter unit/static tests were looking for extracted page/route strings in `backend/server.js`:
   - add-contact test checks `backend/routes/public_profile.js` + `backend/pages/add_contact_page.js`.
   - iOS App Site Association test checks `backend/routes/public_site.js`.
   - CSP/PWA/legal tests read the extracted route modules.
2. Android clean-pub-cache failure: official `isar_flutter_libs 3.1.0+1` lacks AGP 9 namespace/compileSdk. `android/build.gradle` now supplies namespace from manifest/group and compileSdk 36 for `isar_flutter_libs` at configuration/afterEvaluate. Verified with the official clean package locally (`flutter build apk --debug` succeeds) and in GitHub CI.
3. Killer detail: local Windows pub cache had been manually patched earlier; it is now clean (official) and the repo Gradle patch handles it on every machine/CI.

## P3 modularization status

- `backend/server.js` was ~14,381+ lines; now **9,762 lines** after extracting admin UI routes.
- All top-level helper functions are out of `server.js` into tested service modules (billing catalog/provider costs/sessions, booking time/public/reminders, media cleanup/ownership/filter, push, health detail/Supabase/TURN, admin request auth/UI auth/loaders/resolve user/login guard, buyer web auth/activity/email receipt, account 2FA/PII migration, rooms/join tokens/room push, auth helpers/input guard/validate body/upload quota/CSP/public-origin/share token, translation language sanitize/probe runner, landing helpers, etc.).
- Route modules already extracted and registered from `server.js`:
  - `backend/routes/ops.js` — `/api/digest/run`, `/api/ops/deploy-rules`, `/api/ops/backup`, `/api/ops/deploy-storage-rules`, `/api/ops/enable-ttl`
  - `backend/routes/admin_api.js` — `/api/admin/purge-expired-messages`, feedback/reports/whoami/health-detail/users/user phone/export/OTP status/audit
  - `backend/routes/buyer.js` — all buyer portal login/dashboard/notifications/freelancers/saved/bookings/calls/receipts/support/profile routes
  - `backend/routes/public_site.js` — `/api`, landing languages, pricing, privacy, terms, delete-account, static/site mounts, manifest, sw, robots, sitemap, apple association, assetlinks, `/app/:slug`; exports `ANDROID_CERT_SHA256`
  - `backend/routes/public_profile.js` — `/api/public/profile/:slug`, `/cv/:slug`, `/api/public/uid/:slug`, `/m/:slug`, `/add/:contact`, `/p/:slug`, `/u/:slug`
  - `backend/routes/public_booking.js` — availability page/ICS/request/booking-status (bookingLimiter stays wired from server)
  - `backend/routes/admin_ui.js` — admin HTML/UI login/logout, security recovery codes, support inbox/feedback CSV/reply/resolve, feedback resolve, report action
- Tests for route modules: `test_ops_routes.js`, `test_admin_api_routes.js`, `test_buyer_routes.js`, `test_public_site_routes.js`, `test_public_profile_routes.js`, `test_public_booking_routes.js`, `test_admin_ui_routes.js`.

### Remaining route-handler split (next work)

Still in `server.js` (roughly 9.8k lines of middleware, route handlers, WebSocket handlers and constants):
- health/OTP/password/presence routes
- public guest rooms/ICE/waitlist/landing-event routes around public profile/booking boundaries (join secret/service lives in server; pass functions to a route module)
- account 2FA / export / change-number / delete routes
- AI summary/proposal/translate endpoints, notifications/contacts/chat/presence routes
- wallet/balance/deduct/call-end/recharge/p2p/admin wallet/billing/ledger/payment-request/onchain/topup/cleanup/migrate routes
- Public invoice `/i/:token` and proposal `/pr/:token` routes (small next candidate).
- catch-all 404/error middleware
- Inline page HTML is already extracted to `backend/pages/*`; only route handlers remain.
- When extracting routes, update source-string tests that parse `server.js` blocks: `test_web_hardening.js`, `test_admin_reports.js`, `test_legal_ci_hygiene.js`, `test_web_csp.js`, `test_pwa.js`, `test_buyer_privacy.js`, `test_admin_translation_provider.js`, `test_account_reauth.js`, and Dart `test/unit/security_hardening_test.dart` — point them at the new route module while preserving CSP/cache/ownership assertions.
- Preserve behavior; do not delete functions. One subtle latent bug was preserved in join-room selection (`best.expires` is undefined while stored property is `best.exp`); if fixing later, do it as an explicit bugfix with a test.

### Other outstanding items

- Full ARB/intl migration not started (large staged task).
- iOS validation needs macOS: min iOS 13.0, `ios/Podfile` has no old pins, `ios/Podfile.lock` removed; run `pod install` on macOS.
- Upstream Flutter future built-in-Kotlin warnings remain for latest `flutter_callkit_incoming`, `flutter_webrtc`, `photo_manager`; `build_runner` stays 2.4.13 due `isar_generator` constraints.
- Full emulator tests (`Firestore+Storage rules`, call-end, HTTP billing) need Java 25 for `firebase-tools` 16; earlier run passed with temporary portable JDK 25 and alternate ports. Temp JDK 25 lived on C: and was not copied; download again or use CI Java 25 setup.
- Live device/macOS smoke checks remain pending owner verification.

## Verification commands

Backend all non-emulator suites (PowerShell):
```powershell
cd H:\dev\livocal-freelancer\backend
$failed=@(); Get-ChildItem scripts -Filter 'test_*.js' | ForEach-Object {
  $n=$_.Name
  if ($n -match 'emulator|http_billing|loadtest') { return }
  $out = & node "scripts/$n" 2>&1
  if ($LASTEXITCODE -ne 0) { $failed += $n; Write-Output "FAIL $n"; Write-Output ($out | Select-Object -Last 10) }
}
if ($failed.Count -eq 0) { 'ALL NON-EMULATOR BACKEND TESTS PASSED' } else { "FAILED: $($failed -join ', ')"; exit 1 }
```
Flutter: `flutter analyze --no-fatal-infos`, `flutter test`, `flutter build apk --debug`.
Git: commit small steps on `refactor/p3-modularization`, push when complete/approved; latest CI green.

## Conversation memory

This file + `docs/audit-remediation-2026-12-23.md` + `git log` are the durable memory. User communicates in Bangla; keep responses concise, never claim live-ready/complete when route split or ARB migration is still pending, and continue one extraction batch at a time with tests and push after verified.
