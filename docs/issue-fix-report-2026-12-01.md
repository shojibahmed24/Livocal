# Livocal issue-fix report — 2026-12-01

Branch: `main`  
Latest commit: `fe771da` (`feat(email): localized receipts, reminders and booking copy`)

## What was fixed

### P0 — financial / security

- **Call revenue field mismatch** — metrics, ledger table and revenue chart now read
  `retailBdt` first, then fall back to `retailRateBdt`.
- **P2P volume** — only `verified` / `completed` payments count toward BDT and
  USDT volume; pending payments have their own `pendingPaymentsCount`.
- **Phone privacy** — wallets, P2P and recharge APIs no longer return full phone
  numbers. UI shows `••••3902`; CSV recharges are masked too. The audited
  User Detail reveal remains the only full-number path.
- **App Check gap** — `/api/wallet/play/verify` added to the protected path set.
- **Paid-minute KPI** — free admin top-ups / trial grants are excluded from
  `totalPaidMinutesPurchased`.
- **Profit / margin** — added `totalRevenueBdt`, `totalProfitBdt` and a
  consistent `profitMarginPercent`; admin card renamed to **Gross Profit**.

### P1 — wrong data / status

- Buyer receipts now use `bdtAmount` for BDT P2P payments instead of the USD
  `amount` (৳120, not BDT 1).
- Wallets with no wallet document no longer show a fake active 20-minute trial.
- User Detail now queries call billing records by `callerId` / `calleeId` and
  maps the actual ledger fields.
- Refunded recharge rows show struck-through minutes instead of green `+20m`.
- Buyer support and receipt badges now map technical statuses to readable
  labels (`Waiting for support`, `Verified`, `Completed`, etc.).
- A resolved support thread can be replied to again; the reply reopens it.
- New guest bookings store `guestEmail`; buyer accounts can claim email-only
  guest bookings.
- Admin top-up idempotency key is now checked against the target user; reusing
  a key for another user returns `409 idempotency_key_conflict`.
- Top-up modal resets trial/minutes/amount when switching users.
- MFS chat messages now show `৳120` (display amount passed from the payment
  sheet) instead of `$1`; wallet/crypto still show USD.
- Users CSV export no longer uses `orderBy('name')` (which dropped documents
  without a name).
- Admin user-detail calls sort by numeric timestamp.
- Admin support page shows friendly status labels.

### P2 — UX / hardening

- Call ledger shows full date/time, not only clock time.
- Trial chips pass the clicked element instead of relying on global `event`
  (Firefox safe).
- Waitlist CSV has formula-injection protection and a UTF-8 BOM.
- Presence heartbeat throttle is per user UID, so switching accounts no longer
  misses the new user's ping.
- Mobile admin nav has a separate **Call Ledger** entry.
- Financial tables have a **Show more** control; APIs accept up to 1000 rows
  (wallets/recharges/payments/P2P).
- Waitlist signup no longer returns a 500 after saving: the local email regex
  boolean shadowed the imported `isEmail()` helper. Confirmation email is now
  queued after the response and rate-limiting uses the Cloudflare client IP.
- Added localized email copy (en/bn/hi/ar/es/fr/de) for booking, support,
  payment/recharge/trial receipts and booking reminders; Arabic emails use RTL.
- Added payment-approval receipts, admin recharge/top-up receipts, Play purchase
  receipts and a 30-minute booking-reminder job (confirmed bookings starting
  within 24 hours).
- Top-up modal shows the resolved target name / masked phone / UID before
  confirming.
- A failed Resend send can be retried when the same event repeats; `email_log`
  keeps the dedupe key.

## What was already fixed earlier

- Admin auto-refresh lockout loop (`582fec3`).
- Phone resolution from Firebase Auth for top-ups and real trial grants
  (`1efa650`).
- App Check coverage for AI/media/share/profile/presence (`66c2578`).
- Email dedupe and Resend integration (`4528ff5`).
- Active Users, CSV exports, recharge reversal, buyer email (`bbd9143`).

## Verification

- `flutter test` — **189/189 passed**
- `flutter analyze` (targeted changed files) — **0 errors, 0 warnings**, 1 pre-existing info
- `node --check` — clean for server, admin JS, buyer pages, admin support
- Backend:
  - `test:play` 15/15
  - `test:reschedule` 14/14
  - `test:buyer` 4/4
  - `test:admin` 11/11
  - `test:csv` 7/7
  - `test:refund` 6/6
  - `test:email` 7/7

Live checks after deploy:

- `/health` ok; `appCheckEnforced=false`; `email=resend/False`
- `/api/admin/p2p-transfers` — verified BDT 0, pending 3, phones masked
- `/api/admin/wallets` — no `phone` field, `phoneMasked=••••3902`
- `/api/admin/metrics?days=30` — `totalRevenueBdt`, `totalProfitBdt`, margin present
- admin HTML — Gross Profit card, mobile Call Ledger, chip `this`
- buyer CSS — `badge-waiting_admin` present

## Update — 2026-12-02: phone OTP login fixed (app)

Root cause: the app pinned `firebase_auth 4.16.0` while the current Flutter
engine uses the newer Pigeon codegen. The backend verified every code
correctly, but `signInWithCustomToken` threw
`type 'List<Object?>' is not a subtype of type 'PigeonUserDetails?'`, so the
UI showed "Invalid OTP" for a valid code.

Fix in `pubspec.yaml` / `pubspec.lock`:

- `firebase_auth` pinned to **4.20.0**
- aligned `firebase_core 2.32.0`, `cloud_firestore 4.17.5`,
  `firebase_crashlytics 3.5.7`, `firebase_messaging 14.7.10`,
  `firebase_storage 11.6.5`
- `share_plus 7.2.2`, `mime 1.0.6`, `web 0.5.1` override (resolver)

No Dart code changes were needed.

Verified on the TECNO KM6 (`1478238576010453`) with a fresh debug APK:

- Logout → onboarding → Bangladesh (+880) → `01775290702`
- Confirm sheet showed `+8801775290702` (correct, no stale old number)
- SMS code received and accepted; logcat:
  `[AuthRepository] OTP verified via relay: uid=phone_8801775290702`
- No `PigeonUserDetails` exception in logcat
- Profile setup → Home; settings shows `Test User · +8801775290702`
- Force-stop + relaunch keeps the session (no re-login)
- `flutter analyze` — 0 errors, 0 warnings, 135 pre-existing info
- `flutter test` — 189/189 passed

Notes:

- The phone now holds the test account (`+8801775290702`). Switch back with
  Settings → Log out → own number.
- `0 min` on the new account is expected: the 14-day 20-minute trial is
  device-scoped and this phone already used it.
- App Check debug provider stays off unless built with
  `--dart-define=ENABLE_APP_CHECK=true`; enforcement is still owner-side.

## Still open / not done in this pass

1. **App Check enforcement** — owner must complete release signing, Play
   internal-testing upload, Play Integrity registration and set
   `APP_CHECK_ENFORCE=true`.
2. **Resend domain status** — delivery is configured; verify `livocal.app` is
   still `Verified` in Resend after the DNS/nameserver incident.
3. **Twilio global OTP** — `otp.globalConfigured=false`.
4. **Play Billing live** — flag off; Play Console products/service account and
   real purchase test outstanding.
5. **Real-device call test** — still required on the user's phone.
6. **App build** — chat MFS display amount, presence heartbeat and new buyer
   features need a fresh app build/install.

## Notes

- `.superpowers/` remains untracked and was not committed.
- Git push used the `shojibahmed24` GitHub account temporarily and restored the
  previously active account afterwards.
