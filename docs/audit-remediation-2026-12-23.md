# Full Audit Remediation Status — 2026-12-23

Branch: `fix/full-audit-remediation` (not pushed, not merged, not deployed).

## Code fixes landed on this branch

| Area | Audit items | Commits |
| --- | --- | --- |
| Web hardening | C3/W1/W2, W3–W7, W9–W23, B22/B23/B25/B27 | `828be1f`, `a5df20c` |
| Billing integrity | C2/B1, B9, B22 | `3265c46`, `1788705` |
| Auth/data/media | C1/A1, H2–H10, R1–R24, B11–B21/B24/B28 | `e6ce027`, `d4de48b`, `1788705` |
| Flutter P0 | H11–H17/A2–A8 | `88a4fa4` |
| Flutter P1/P2 | A10–A25, call races/CallKit, QR, WebView, cache, FCM, localization | `c8efa86`, `9667a0d` |
| Supply chain/release | S1–S3, S6, S8, S11–S16, MPL notice, action SHA pins, full audit clean | `a80aa70`, `6ddeea8` |
| Dependencies/toolchain | S7, S13 direct upgrades; Android SDK/Gradle/AGP/Kotlin; API migrations | `2584618` |

Key changes include CSP/nonce enforcement and externalized JS, server-owned
media deletion checks, transactional free-trial device/phone binding, strict
USDT verification, App Check guards and client headers, hardened Firestore and
Storage rules with TTL indexes, secure room-token storage, app-lock/status
privacy fixes, disappearing-message purge, App Links/AASA/iOS privacy manifest,
Node 22/CI audit gates, scrubbed PII fixtures, and release/ops docs aligned with
the current relay.

## Verification run (local working tree)

- Backend: `node --check server.js`, `npm audit` (0 vulnerabilities including
  dev tooling after `firebase-tools@16.0.1` + patched `glob`/`minimatch`
  overrides), and all non-emulator `scripts/test_*.js` suites pass.
- Emulator: Firestore rules, Storage rules (`test_storage_rules_emulator.js`),
  call-end, and HTTP billing suites pass against the local emulator on JDK 25
  (alternate ports used where the default port was occupied).
- Flutter: all direct packages upgraded to current majors (Firebase 5/7/14/17,
  flutter_webrtc 1.8, Riverpod 3.5, file_picker 13, flutter_contacts 2.6,
  emoji_picker_flutter 5, share_plus 13, open_filex 5); `flutter pub upgrade`
  refreshed 23 further packages within constraints; `flutter analyze
  --no-fatal-infos` reports no errors/warnings, `flutter test` passes 326 tests
  (1 skipped); live pinned TLS test passes.
- Android: `flutter build apk --debug` succeeds with AGP 9.2.1 / Gradle 9.4.1 /
  Kotlin 2.4.0 / compileSdk 37 (`0.2.1+45`, 2026-12-23); merged manifest has no
  `AD_ID`/`ACCESS_ADSERVICES_*` permissions and no dependency-check suppression.
- Debug APKs copied for device testing:
  `C:\Users\rajsh\Desktop\Livocal-APKs\Livocal-v45-debug-2026-12-23.apk` and
  `C:\Users\rajsh\Desktop\Livocal-APKs\Livocal-deps-debug-2026-12-23.apk`.

## Still owner/live-verification work (not claimable as done)

- Rotate/re-enroll admin TOTP if the deleted local QR was ever used; rotate or
  revoke any stale Azure key outside the repo; review production payment/admin
  logs and legacy PII cleanup (`phone`, `buyers`, `phone_index`, call summaries).
- Configure Render/Cloudflare secrets (`APP_CHECK_ENFORCE`, TURN, provider keys,
  `RULES_DEPLOY_SECRET`, `ANDROID_CERT_SHA256`), verify 429 limits, complete a
  Firestore backup and restore drill, and confirm live provider probes.
- Register Play Integrity/App Check release tokens, configure Play signing and
  App Links release SHA-256, then run two-device smoke tests (including guest
  browser call, background ring/CallKit, and logcat).
- GitHub governance: protect `main`, require reviews/checks, and resolve the
  remaining Dependabot PRs (workflow action refs are now pinned by commit SHA).
- `PinnedTls` now anchors Livocal API traffic to the exact GTS WE1
  intermediate certificate (`assets/certs/gts_we1.pem`, SPKI
  `kIdp6NNEd8wsugYyyIYFsi1ylMCED3hZbSR8ZFsa/A4=`) instead of broad public CA
  roots; leaf SPKI hard-pinning is intentionally not used because automatic
  leaf renewal would lock users out. Live `package:http` test against
  `https://livocal.app/health` passes with the pinned context.
- P3 modularization started in small verified steps on branch
  `refactor/p3-modularization`: `app_localizations.dart` was reduced from
  ~10.9k lines to lookup/notifier logic with the data maps split into
  `localization/core_maps.dart`, `phase_maps.dart` and `patch_maps.dart`
  (canonical merged-map SHA-256 verified unchanged), and `server.js` now reuses
  `services/admin/csv.js` `csvCell` instead of a duplicate, plus the Cloudflare-
  aware `requestClientIp` resolver extracted to `services/http/client_ip.js`
  with spoofing regression tests, booking availability/time helpers moved to
  `services/booking/time.js`, and admin feedback filtering/note sanitization
  moved to `services/admin/feedback.js` / `services/validation.js`, plus
  address/secret/username/JSON-safe helpers moved to `services/crypto`,
  `services/security`, `services/profiles` and `services/http`, each with
  direct unit coverage, and AI summary/proposal parsing/fallback helpers moved
  to `services/ai/parsing.js` with unit tests, and public privacy/terms/admin
  waitlist page templates moved to `pages/legal_docs.js` and
  `pages/admin_waitlist.js`, and share/deep-link pages (`/m`, `/add`, invoice,
  proposal) moved to `pages/message_link_page.js`, `add_contact_page.js`,
  `invoice_page.js`, `proposal_page.js`, plus request input guard, buyer date/
  mask/reschedule formatting and paid AI model policy moved to
  `services/http/input_guard.js`, `services/buyer/formatting.js`,
  `services/ai/models.js`, plus live language sanitization to
  `services/translation/language_sanitize.js`, ledger cost resolution to
  `services/billing/provider_costs.js`, and public host/booking-day/review
  loaders plus bounded profile-view throttle to `services/booking/public.js`
  and `services/profiles/view_throttle.js` (with direct unit tests), and
  expired disappearing-message/status cleanup jobs to
  `services/media_cleanup_jobs.js`, admin phone/UID resolution to
  `services/admin/resolve_user.js`, and admin login-failure tracking to
  `services/admin/login_guard.js`, billing pack/deposit gateway catalog
  caching to `services/billing/catalog.js`, FCM token lookup/multicast push
  and dead-token pruning to `services/notifications/push.js`, and buyer
  booking/receipt/saved-freelancer/support loaders to
  `services/buyer/activity.js`, Supabase chat bucket health/bootstrap to
  `services/health/supabase_bucket.js`, Metered TURN credential fetching to
  `services/turn/metered_ice.js`, recharge receipt email delivery to
  `services/email/recharge_receipt.js`, admin request auth/CSRF/audit helpers
  to `services/admin/request_auth.js`, account 2FA TOTP/recovery helpers to
  `services/account/two_factor.js`, admin feedback/report loaders to
  `services/admin/loaders.js`, CSP header builders to `services/http/csp.js`,
  admin UI login/security/auth gate to `services/admin/ui_auth.js`, and buyer
  web auth/language/login-page helpers to `services/buyer/web_auth.js`,
  boot payment-PII migration to `services/account/payment_pii_migration.js`,
  booking reminder job to `services/booking/reminders.js`, canonical
  public-origin resolution to `services/http/public_origin.js`, and
  provider-agnostic translation probe state/generation guards to
  `services/translation/probe_runner.js`, detailed health payload building
  to `services/health/detail.js`, guest-room tokens/registry service to
  `services/rooms/join_rooms.js`, guest-room incoming-call push helper to
  `services/rooms/room_push.js`, request body validation middleware to
  `services/http/validate_body.js`, Firebase auth middleware/account
  re-auth/password/OTP helper service to `services/auth/helpers.js`, upload
  quota guard to `services/http/upload_quota.js`, room language resolution to
  `services/rooms/room_lang.js`, owned-media filter to
  `services/media/owned_filter.js`, call billing session registry/cleanup to
  `services/calls/billing_sessions.js`, landing language/render helpers to
  `services/site/landing.js`, and share token generation to
  `services/http/share_token.js`. All top-level helper function declarations
  have moved out of `server.js`, and internal digest/deploy-rules/backup/TTL
  ops handlers now register from `routes/ops.js`, and authenticated admin API
  routes (feedback, reports, users, exports, audit, health/OTP status) register
  from `routes/admin_api.js`, buyer portal login/pages/mutations register
  from `routes/buyer.js`, public landing/pricing/legal/PWA/app-links/site
  routes register from `routes/public_site.js`, and public profile/CV/message/
  add-contact/username routes register from `routes/public_profile.js`, and
  public booking availability/page/ICS/request/status routes register from
  `routes/public_booking.js`, admin HTML/UI login/security-recovery/
  support-inbox/feedback/report routes register from `routes/admin_ui.js`
  (covered by `scripts/test_admin_ui_routes.js`), and tokenized public
  invoice/proposal pages register from `routes/public_token_pages.js`
  (covered by `scripts/test_public_token_pages_routes.js`). Full ARB/intl
  migration and the remaining route-handler split remain staged for further
  dedicated steps with full regression validation.
- CI fixes for the P3 branch: the add-contact static security test now checks
  the extracted page module, and `android/build.gradle` supplies AGP 9
  namespace/compileSdk metadata for legacy `isar_flutter_libs` on clean pub
  caches.
- iOS validation still needs macOS: deployment target is now 13.0, `Podfile`
  uses no old git-tag pins, and `Podfile.lock` was removed (run `pod install` on
  a Mac). Some Android plugins still emit Flutter's future built-in-Kotlin
  warning (their current upstream releases apply KGP), and `build_runner` stays
  at 2.4.13 because `isar_generator` constrains `build`/`analyzer`; see
  `flutter pub outdated` for the remaining transitive/dev constraints.
