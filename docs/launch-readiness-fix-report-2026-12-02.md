# Livocal launch-readiness fix report — 2026-12-02

> **Historical snapshot.** This report predates removal of Microsoft Azure
> Speech and later security hardening. Current provider, privacy and deployment
> state is documented in `docs/TRANSLATION-PROVIDERS.md`, `docs/DEPLOYMENT.md`
> and `docs/OPS-RUNBOOK.md`.

Branch: `main`  
Scope: all P0/P1 items from the 2026-12-02 audit that can be fixed in code,
plus the multi-language call correction.

## What changed

### 1. Any two languages (voice translation)

- Azure handles 25 languages directly. For every other pair in the app's
  72-language registry, the relay now automatically starts a **Gemini Live**
  fallback instead of dropping the call to direct voice
  (`backend/services/translation/index.js`).
- Gemini target codes are normalised (`bn-IN → bn`, `zh-TW → zh`,
  `tl → fil`, `no → nb`).
- `npm run test:languages` reads `call_language.dart` and fails if any app
  language lacks a target or a sample pair has no engine.
- Azure proof script now covers more voices; live PASS results:
  - bn → hi, hi → ar, es → fr, de → ja, ar → tr (voice-to-voice, 80–126 KB audio)
  - de → ja produced Japanese, ar → tr produced Turkish.

### 2. Media lifecycle and privacy

- New `backend/services/media_cleanup.js`:
  - Cloudinary public-ID parsing + Admin API deletion.
  - Recursive Supabase listing + bulk deletion.
  - Authenticated `/api/files/private/...` URL → exact object deletion.
- Account deletion now:
  - deletes sent private Supabase chat files (`chat/<uid>/`),
  - deletes Cloudinary avatars/status/portfolio media,
  - deletes public profile + slug claim, public invoice/proposal snapshots,
  - deletes bookings, reviews and feedback,
  - still deletes calls/statuses/chats/legacy Firebase Storage.
- Status sweeper deletes expired status images after 24 h.
- Disappearing-message sweeper and "delete for everyone" now delete the
  media bytes too.
- Chat attachments remain private Supabase objects (the earlier audit
  statement that all chat media was public Cloudinary was wrong).

### 3. Support inbox

- `POST /api/feedback` stores the message and emails `SUPPORT_EMAIL`
  (default `support@livocal.app`).
- Admin support page now lists app feedback, masks the phone number and can
  mark items resolved.
- `GET /api/admin/feedback` added for API clients.
- Firestore rules now reject direct client writes to `feedback` (relay only).
- App "Contact support" now calls the relay instead of writing an unread
  Firestore document.

### 4. Legal pages

- Privacy policy now names **Microsoft Azure Speech** for voice and
  **Google Gemini** for fallback voice/text, plus Cloudinary, Supabase,
  Firebase, Render and Resend.
- Privacy policy/delete page now describe media deletion accurately.
- Terms now cover manual bKash/Nagad/Binance/USDT purchases, manual refunds,
  no escrow, and a crypto-law notice.
- DATA_SAFETY.md updated to the custom domain and the real providers.

### 5. Push notifications

- Tokens are stored as a `tokens` array (multi-device) plus legacy `token`.
- Backend sends to every device and prunes unregistered tokens.
- Logout removes this device's token.
- Fixed the delete-message push reading `users/{uid}.fcmToken` instead of
  `fcmTokens/{uid}.token`.
- Fixed the disappearing-message purge push using the same wrong field.

### 6. Other P1 fixes

- Isar startup race: `addMessage`/`addMessages` are guarded and awaited.
- App Links: `https://livocal.app/u/<username>` and `/chat` filters added;
  deep-link handler accepts them. `assetlinks.json` now returns the debug
  fingerprint by default; add the Play signing SHA in
  `ANDROID_CERT_SHA256` before release.
- Removed the dead "Security notifications" switch and the non-functional
  "Change number" row; settings copy updated in all 7 locales.
- Manual bKash/Binance/Crypto tiles are hidden when the Play Billing build
  flag is on; Play build is Play-Billing-only.
- Firebase Analytics added (`login_success`, `message_sent`, `call_started`,
  `recharge_submitted`).
- Real account data export: `GET /api/account/export` + share JSON from
  Settings → Account → Request account info.
- Keepalive workflow pings `/health` every 10 minutes; Firestore backup
  workflow added (runs when `GCP_SA_KEY` + `FIRESTORE_BACKUP_BUCKET` exist).
- Health now reports `geminiConfigured`, `translationFallback`,
  `androidAppLinksConfigured`, `digestConfigured`, `supportEmailConfigured`.

## 2026-12-02 late pass — residual hardening

### Private status media
- New `/api/status/media` uploads status images to the private Supabase
  bucket (`status/<uid>/…`), not Cloudinary.
- `/api/files/private/status/…` only streams to the author or a uid in the
  status document's `allowedUserIds`.
- Status viewer sends the Firebase auth header; account deletion now removes
  `status/<uid>/` objects too. Old Cloudinary status images are removed by the
  24-hour sweeper.

### Paid AI model
- Proposal and summary models are sanitised: any `:free` OpenRouter model in
  the Render environment is ignored and replaced with
  `deepseek/deepseek-v4.1-flash-1017`.
- Live `/health` now reports:
  `openrouterModel=deepseek/deepseek-v4.1-flash-1017`,
  `openrouterModelIsFree=false`.

### Server-side two-factor authentication (TOTP)
- `account_security/{uid}` stores the TOTP secret and hashed recovery codes;
  client access is denied by Firestore rules.
- Setup/enable/disable endpoints, QR/Authenticator enrollment screen and
  one-time recovery codes.
- OTP login returns a short-lived challenge (no custom token) when 2FA is on;
  `/api/auth/2fa/verify` verifies TOTP/recovery code and then signs in.
- New `twofa_challenges` TTL index.

### Phone number change
- `/api/account/change-number` consumes an OTP sent to the new number and
  updates the Firebase Auth phone while keeping the same UID (data preserved).
- Settings → Account → Change number screen added; app asks the user to sign
  in again with the new number.

### Load check
- `npm run test:load` (30 concurrent, 300 requests to health/API/legal):
  **300/300 HTTP 200, p50 93 ms, p95 431 ms, p99 511 ms, 0 failures**.
  This is a public-endpoint baseline, not a call/AI concurrency test.

### App Check
- New status/2FA/change-number/feedback/export routes now send App Check
  tokens and are in the protected-path set. Enforcement still requires Play
  Integrity and remains owner-side.

### Still not fully implemented
- Certificate pinning: deliberately not enabled (live certificates rotate;
  a bad pin bricks the app). Needs a managed pin/backup-pin plan.
- Root/emulator detection: not enabled; needs a maintained native library and
  a false-positive policy.
- App Check enforcement: waits for Play-signed build.
- Real two-device QA and release/R8 smoke test still pending.

## Verification

- `flutter analyze`: **0 errors, 0 warnings**, 134 pre-existing info notices.
- `flutter test`: **191/191 passed**.
- Debug arm64 APK built: `build/app/outputs/flutter-apk/app-debug.apk`
  (188 MB, 2026-12-02 16:19). Installed on the TECNO KM6 and launched.
- On-device smoke test:
  - launch OK; no `PigeonUserDetails` or Isar startup error
  - Settings shows the new 2FA/Change number rows and the corrected
    “App lock PIN and account deletion” subtitle
  - 2FA setup produced a QR, enable stored the secret and recovery codes
  - logout → OTP login → **2FA challenge screen** → fresh TOTP accepted →
    Home; 2FA disable also verified
  - Request account info opened the Android share sheet with the JSON export
  - Change number screen opens with the current number
  - Status image posted from the gallery; Firestore contains
    `mediaUrl=https://livocal.app/api/files/private/status/phone_.../....jpg`
    (private Supabase proxy, not Cloudinary), and the viewer displayed it
  - (First 2FA attempt failed because the PC clock was 43 s behind; the
    verifier now allows ±60 s clock skew. A real authenticator uses phone time.)
- Certificate pinning + root detection:
  - `network_security_config.xml` pins livocal.app to leaf + Google Trust
    Services WE1 + GTS Root R4, expiry 2027-03-31, with
    `docs/certificate-pinning-plan.md` rotation/rollback steps.
  - Native `com.livocal.app/security.isRooted` checks test-keys/su/Magisk;
    `SecurityService` logs a `rooted_device` signal (warning, not a block).
  - Scope note: NSC applies to native traffic; Flutter `dart:io` HTTP/WS uses
    BoringSSL, so full Dart-side pinning needs a custom client later.
  - Pinning build installed: app launched, Home loaded, no SSL/certificate
    errors in logcat.
  - Two-device translated call QA is still pending (needs a second phone with
    a second account/SIM; emulator image provisioning stalled on this PC).
- Backend:
  - `node --check server.js` clean
  - `test:languages` 72 languages / sample pairs pass
  - `test:media` pass
  - `test:admin` 11/11
  - `test:buyer` 4/4
  - `test:reschedule` 14/14
  - `test:refund` 6/6
  - `test:csv` 7/7
  - `test:email` 10/10
  - TOTP generate/verify proof: valid code accepted, `000000` rejected
- Azure voice proof: bn→hi, hi→ar, es→fr, de→ja, ar→tr pass.
- Live after deploy:
  - `/health` shows `geminiConfigured=true`, `translationFallback=gemini`,
    `androidAppLinksConfigured=true`, `digestConfigured=true`,
    `openrouterModel=deepseek/deepseek-v4.1-flash-1017`
  - `/.well-known/assetlinks.json` returns 200 with the debug fingerprint
  - privacy policy contains Microsoft Azure/Supabase; terms contain the
    manual-payment/no-escrow text
  - `/api/account/export` and `/api/admin/feedback` return 401 without auth
  - new `/api/status/media`, `/api/account/change-number` and
    `/api/account/2fa/setup` return 401 without auth; `/api/auth/2fa/verify`
    returns 400 for an empty challenge


## Commits

- `eb90418` fix(recharge): clear sender ID when switching to Binance/crypto
- `78e81b3` feat(relay): any-language fallback, media cleanup, support inbox, multi-device push
- `088868d` feat(relay): account data export, support-thread cleanup and push token pruning
- `dec6da3` fix(app): multi-device push, App Links, analytics, data export and safer recharge fields
- `cb47029` fix(media): use Cloudinary public_ids[] array parameter for deletion
- `1893739` docs: record launch-readiness fixes and verification
- `f4eed6f` build: add -PlayBilling release switch to hide manual gateways
- `d5c3574` feat(security): private status media, TOTP 2FA, phone change, paid AI model
- `f410892` feat(app): private status media, server 2FA, phone change and App Check headers
- `710afef` fix(2fa): rate-limit login challenge verification
- `ea311fc` test(auth): cover 2FA challenge and document hardening pass
- `9bb295f` debug(2fa): log verification failure reasons
- `738213d` feat(security): managed certificate pins and root detection signal


## Web UI hardening (2026-12-02)

- New shared `/site/brand.css` (landing tokens, Sora + Noto Bengali fonts,
  focus rings, reduced-motion, print rules) drives the legal, pricing and
  browser-room pages.
- Privacy, Terms and Delete-account moved off their old inline palettes onto
  the landing brand (`#34d399`). The privacy text now describes private
  Supabase status media instead of Cloudinary.
- Buyer portal accent changed from `#18c98b` to the shared `#34d399`, with Sora
  headings, `:focus-visible` rings and reduced-motion support.
- New public `/pricing` page (also `/plans`): Free vs Premium $5, the official
  minute packs from `services/billing/packs.js` (60/180/500 minutes, BDT and
  USD), payment/refund FAQ, a Bangla summary and the legal footer. Linked from
  the landing page and the sitemap.
- Browser guest-room page rebuilt on the brand layer with labelled controls,
  `role=status` / `role=alert` live regions, `noindex`, focus and motion
  support.
- Lighthouse on the live pages: `/pricing` and `/privacy-policy` both score
  1.00 for Accessibility, Best Practices and SEO with zero failing audits.
  Privacy now has a `main` landmark, meta description and canonical URL.
- `brand.css` and `buyer.css` URLs are cache-busted with the deploy commit
  (`?v=<hash>`); legal-page HTML caches for 5 minutes so a deploy cannot leave
  a stale stylesheet link behind.
- Admin support feedback now has search, status filter, 20-row pagination and
  CSV export (formula-injection safe, masked phone numbers), plus a responsive
  filter bar and better mobile table touch/wrapping.
- Tests: `test:admin` 11/11, `test:buyer` 4/4, `test:csv` 7/7, `test:pricing`
  passed, and every changed backend file passes `node --check`.
  `test:reschedule` is date-sensitive: its fixture booking (2 Dec 2026, 10:00)
  is already in the past when run today, so it fails for a pre-existing reason
  unrelated to these changes.

## Backend-controlled minute packs (2026-12-02)

- Prices and minutes now live in Firestore `system_config/minute_packs`; the
  defaults in `services/billing/packs.js` are only the launch fallback.
- New admin editor at `/admin/minute-packs` (linked from the dashboard side
  nav) edits minutes, BDT and USDT per pack, validates every field, writes an
  `admin_audit` entry, and can reset to defaults. It uses the existing admin
  session + CSRF protection.
- Public `/pricing` renders packs from the backend (prices, minutes, savings
  and the Bangla summary are all computed). The landing page links to it.
- The app fetches minutes/prices from `/api/wallet/deposit-info`; the recharge
  sheet no longer contains hardcoded amounts or minute counts. Manual payment
  requests already ignore client amounts and use the server pack; Play
  verification now credits the backend-configured minutes too.
- Server-rendered fields are escaped; CSV/admin pages keep their existing auth.
- Tests: `test:packs` (defaults/merge/strict validation/Play mapping/pricing
  render/admin render), `test:pricing`, `test:play` 15/15, `test:admin` 11/11.
  Dart: `minute_pack_test` covers parsing plus aliases; `flutter analyze` has
  0 errors/warnings and `flutter test` passes **194/194**. Debug APK rebuilt at
  `build/app/outputs/flutter-apk/app-debug.apk`.
- Owner action: open `/admin/minute-packs` after signing in to `/admin`, set the
  final minutes/BDT/USDT and save. Google Play prices stay in Play Console.

## P0 remediation (2026-12-03)

- **SEC-01 fixed:** `firestore.rules` now allows `get` on a known
  invoice/proposal token but denies `list`; live probe returns **403** for
  collection listing and **404** for a missing token (get allowed). This closes
  the unauthenticated snapshot enumeration.
- **Rules deployment fixed:** added `POST /api/ops/deploy-rules` (uses the
  relay's Firebase service account) and rewired
  `.github/workflows/deploy_rules.yml` to trigger Render, wait for the endpoint,
  and release the repo's rules. The missing `FIREBASE_SERVICE_ACCOUNT` GitHub
  secret is no longer required; the workflow run succeeded and the live release
  was verified.
- **Browser call promise fixed:** 7-language landing copy now says browser
  rooms are voice-only and translated calls run app-to-app. The misleading
  "client never installs anything for translation" claim was removed; the
  room and pricing pages carry the same clarification.
- **Backup path added, owner-blocked:** `POST /api/ops/backup` and the daily
  `firestore-backup.yml` start a managed Firestore export. The export API
  currently returns `PERMISSION_DENIED: This API method requires billing to be
  enabled` for project `livocal24`; Firebase/GCP Blaze billing must be enabled
  before backups can run.
- **Support email:** `SUPPORT_EMAIL` was added to `render.yaml`, but the live
  service is not blueprint-synced (`supportEmailConfigured=false`); it must be
  set in the Render dashboard, and the mailbox created/monitored.
- **Availability:** keepalive now runs every 5 minutes and was manually
  dispatched successfully; Render free plan still sleeps. An always-on plan is
  required for launch.
- **Tests:** `test:rules`, `test:pricing`, `test:packs`, `test:play` 15/15,
  `test:admin` 11/11, `test:buyer` 4/4, `test:csv` 7/7 all pass. Backend
  syntax checks pass.

## Phase 1 remediation (2026-12-03)

- Calls are now immutable for billing-relevant fields; only status, connected
  time and language codes can be updated by participants. Billing ledger rates
  come from the current pack config (`USD_BDT_RATE` /
  `GEMINI_MINUTE_COST_USD` overrides), not hardcoded ৳20/120.
- Public profile links (GitHub, LinkedIn, website, CV, portfolio, case study)
  only render `http(s)` URLs; JSON-LD escaped; `javascript:`/`data:` links are
  neutralized. Profile rating aggregates are frozen in rules (server-only).
- Chat uploads no longer accept `.apk`; non-media private files are served as
  downloads. Server share tokens use `crypto.randomBytes`.
- Invoice/proposal pages are noindex (`meta` + `X-Robots-Tag`) and robots.txt
  blocks `/i/`, `/pr/`, `/room/`, `/buyer/`.
- Temporary call transcripts (up to 24 h) are now disclosed in privacy/FAQ in
  all 7 languages.
- Dart-side TLS pinning is active for `livocal.app`/`www.livocal.app` using a
  host-aware `HttpOverrides` factory and the GTS WE1 + Root R4 + GlobalSign
  roots (verified by `tool/check_pinning.dart`); Firebase/Cloudinary keep the
  platform trust store. A 13+ confirmation checkbox was added to signup.
- A Storage rules deploy endpoint/workflow was added, but the Firebase Storage
  bucket is not provisioned in the project yet (`NOT_FOUND`), so the workflow
  step is skipped until the owner creates the bucket. TTL enablement returns
  `403` because the relay service account lacks `datastore.indexAdmin`; the
  endpoint is ready for the owner to grant IAM and run once.
- Cloudflare's `CF-Connecting-IP` header is now trusted only when the TCP peer
  is a Cloudflare edge address; a direct Render request cannot spoof the IP
  bucket. Enforced CSP (`script-src 'self'`) is live on `/pricing`, terms,
  delete-account and invoice/proposal pages; pages with inline scripts still
  need a nonce migration.
- The relay now reports Express and process errors to `ERROR_WEBHOOK_URL` when
  configured; `/health` exposes `errorReportingConfigured` for ops.
- Invite friend points to `https://livocal.app`; app-lock screen has “Forgot
  PIN? Sign out”; Help has a Terms of Service action.
- CI now runs the full backend suite and the date-sensitive reschedule fixture
  was moved to a future date; `@google-cloud/firestore` is an explicit
  dependency so CI installs it.
- Tests: Flutter CI green, backend full suite green (rules, packs, pricing,
  play 15/15, admin 11/11, buyer 4/4, csv 7/7, reschedule 14/14, refund 6/6).

## Still owner-side (cannot be fixed from this repo)

1. **Play Billing**: enable products + service account, build with
   `PLAY_BILLING_ENABLED=true`, upload signed AAB. Manual gateways are hidden
   in that build.
2. **Release signing**: `android/key.properties` + keystore; add Play signing
   SHA to `ANDROID_CERT_SHA256`. Release R8 build must be smoke-tested.
3. **App Check**: register Play Integrity, then `APP_CHECK_ENFORCE=true`.
4. **Render**: upgrade from free to always-on for launch (keepalive is only a
   stopgap). Confirm `DIGEST_SECRET` and `SUPPORT_EMAIL` in Render.
5. **International SMS**: Twilio still off; only +880 signup. Email OTP is the
   recommended alternative if global signup is needed before Twilio.
6. **Real two-device QA**: translated bn↔en and non-English pairs, incoming
   call with app killed, airplane-mode recovery, minute deduction.
7. **Legal/ops**: confirm `support@livocal.app` inbox is monitored; crypto
   availability in Bangladesh needs local legal review.
8. **iOS**: PushKit work is still pending; v1 should be labelled Android-only.

## Known residual privacy note

Status images are uploaded to the private Supabase `status` bucket and served
through the authenticated relay proxy (`/api/files/private/status/...`), which
allows only the author and `allowedUserIds`. Chat attachments are private too.
The 24 h sweeper still deletes expired status media.

## UI hardening pass (2026-12-02)

- Security screens localized in all 7 app languages (en, bn, hi, ar, es, fr,
  de): 2FA setup, 2FA login challenge, change number, recovery-code dialog and
  export progress.
- Copy fix: the 2FA challenge field is now "Authenticator or recovery code"
  (6-digit TOTP or a 10-12 character recovery code), matching the server.
- Recovery codes dialog gained a **Copy all** action; codes stay single-use.
- Settings: "Payment Receiving Accounts" row and payment labels localized.
- Recharge sheet: bKash/Nagad, Binance Pay, Crypto USDT, TRC20/BEP20 and the
  promo hint are localized; crypto network chips moved to a `Wrap`, removing
  the Arabic RTL / large-font overflow.
- Design tokens: wallet gradients, pack-card surfaces, popular badge, decline
  button and call-session colours now use `AppColors` instead of local hex
  values.
- Account export shows a progress dialog and always closes it on success or
  failure.
- Login country: the last selected country is persisted (`last_country_code`)
  and restored after logout; device locale, then Bangladesh, remain fallbacks.
- Tests: added a country-restore unit test; localization key parity covers the
  new strings in every locale.

## Localization + RTL pass (2026-12-03)

- Added `_phase2Values` to `app_localizations.dart`: 65 new keys for chat
  settings, contact profile (block/report/disappearing/encryption), signup
  profile details, the text status composer, the media viewer, and CRM
  reminder notifications, translated into all 7 locales.
- Removed hardcoded strings from those screens; report reasons keep canonical
  English values in Firestore while the UI shows localized labels.
- CRM follow-up and invoice reminders now build their notification title/body
  in the saved app language instead of shipping an English/Bangla mix.
- Replaced physical `left`/`right` padding and end-aligned `Positioned` badges
  (send FAB, online dot, profile photo badge, scroll-to-bottom) with directional
  variants for Arabic RTL.
- Wallpaper palette names are no longer user-visible raw English; selection
  collapses to a localized "Solid color" label.
- `flutter analyze`: 0 errors / 0 warnings (121 info-level lints).
- `flutter test`: 196 passed, 1 skipped (manual live-TLS check).

## Backend hardening (2026-12-03)

- `/health` no longer publishes provider names, model IDs or configuration
  flags; it returns only status, uptime and timestamp. The full detail moved to
  `GET /api/ops/health-detail`, guarded by the ops deploy key.
- Browser requests that miss every route now get a branded 404 page; API
  clients get `{"error":"not_found"}`. Unhandled errors return a branded 500
  page or `{"error":"internal_error"}`; both are `no-store` and `noindex`.
- Added `test:errors` to the backend CI step; it checks HTML escaping of the
  error page (title/URL) so a reflection bug cannot land.
