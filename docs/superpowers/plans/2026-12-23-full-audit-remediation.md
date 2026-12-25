# Full Security Audit Remediation Plan (2026-12-23)

**Spec:** `C:\Users\rajsh\.opencode\plan\livocal-full-project-audit-2026-12-22.md`

**Goal:** Remediate all actionable Critical/High/Medium/Low findings from the 2026-12-22 full-project audit without regressing existing provider, billing, call, chat, rules, or release behavior.

**Architecture:** Work in small phases (P0 security/financial, P1 privacy/data lifecycle, P2 web/CSP/console/AI-tell, P3 supply-chain/CI/repo), each with failing regression tests first, minimal targeted fixes, and full verification before moving on. Preserve existing public APIs/client contracts unless the audit specifically requires changing them.

**Global Constraints:**
- No secrets in code/reports/commits; never print local secret values.
- Keep same-language guard, server-side pricing, provider pinning, and existing provider behavior intact.
- Existing legitimate client flows must keep working: call fields allow-list, WebRTC signaling, chat/status edits/tombstones, buyer portal, provider admin, Play Billing, PDF/invoice/proposal pages.
- No destructive bulk production changes without owner approval; code fixes first, owner actions documented separately.
- Every security fix must include an adversarial or regression test (or static/emulator test where runtime integration is impractical).
- Use `node --check backend/server.js`, targeted backend tests, full 41-script suite, emulator suite on alternate ports when 8080 is occupied, `flutter analyze --no-fatal-infos`, full `flutter test`, debug APK build where Flutter/Android changes occur.

## Review Focus (risk areas not to regress)
1. Adversarial client input: attachment URLs/file names, display names, media URLs, redirect targets, email/booking claims.
2. Server-owned billing/identity state: metering cadence, call-end reconciliation, trial fingerprints, call fields used in billing.
3. Existing Firestore client contracts: call create/update allow-list, message/system-message creation, status updates, owner subcollections.
4. Lifecycle/state isolation: logout residue, app lock initial frame, cross-account files/notifications, call cancel/hangup cleanup.
5. Browser/Android runtime security: CSP/nonce correctness, file/origin checks, keyguard scope, CallKit/WebView permissions.

---

## Phase P0 — Critical / High security & financial

### Task 1: Web output safety & browser security
- [ ] Escape all script-embedded JSON (`<`, U+2028/U+2029) in booking/room and any other page; validate display names; add CSP to `/book`; safe nonce scripts for print buttons on `/i`/`/pr`.
- [ ] Fix `safeBuyerNext` backslash/control-char open redirect; set `Cache-Control: private, no-store` for tokenized invoice/proposal pages.
- [ ] Add admin cookie-POST CSRF protection (double-submit/header) while preserving admin JS/API calls; tests for XSS payload, redirect payloads, print handler, cache headers.

### Task 2: Billing meter & callee lifecycle
- [ ] Time-anchored server metering (bill elapsed minutes even if socket closed at tick; charge at finalization on all paths).
- [ ] Reconcile on WS call_ended/grace expiry/provider close/session timeout; keep `/api/wallet/call-end` idempotent.
- [ ] Require/attach callee translation sessions to active caller billing session; stop callee session on caller finalize; tests/emulator for disconnect/reconnect across tick and callee cleanup.

### Task 3: Backend authorization/data integrity
- [ ] Media deletion ownership: server-owned registry or strict per-user path/prefix verification for Cloudinary/Supabase cleanup, delete-message, account-delete, sweepers.
- [ ] Account deletion completion: remove uid-scoped buyer/profile/order/phone/payment/device data, revoke buyer sessions, fix attachment/legacy storage scopes; add emulator tests.
- [ ] Buyer email claim: require verified email/phone proof (remove unverified email claim); update page flow/tests.
- [ ] Trial: transactional fingerprint/wallet creation; reject repeat/random device abuse where feasible; tests.
- [ ] Crypto verification: exact USDT contracts per chain, confirmation checks, invalid token tests.
- [ ] Review anti-abuse: only verified completed calls/review eligibility; tests.
- [ ] App Check normalized path matching + all sensitive routes + client App Check headers.
- [ ] WebSocket limits (`maxPayload`, frame/backpressure) without breaking audio/offer sizes; tests.

### Task 4: Firestore/Storage rules hardening
- [ ] Message/attachment/status validation & immutability; system-message action restrictions; chat_settings pair validation; profiles slug/rating/viewCount freeze; calls display/type/callId binding; booking identity fields; notify delete ownership checks.
- [ ] Profiles slug/public deletion semantics; storage CV `documents/` rule, content-type/size/list constraints.
- [ ] Expand emulator tests (collection/operation matrix, queries, malicious payloads, storage static/rules checks); handle existing client contracts.

### Task 5: Flutter critical/high security
- [ ] URL allow-list for private files/auth headers; block foreign hosts/redirects; sanitize attachment fileName/path; enforce download policy/size limits.
- [ ] Remove MainActivity keyguard/full-screen flags except verified CallKit; fix app lock fail-closed/state propagation/grace reset; clear all account-scoped local data/notifications/cache on logout.
- [ ] Status privacy selection UI + fail-closed logic; plaintext contacts→client-side hashed matching or truthful consent/copy; remove dummy bKash number and block empty recipient.
- [ ] App Check headers on protected client paths; background/activated state safe.
- [ ] Add focused Flutter unit/widget tests for all above.

## Phase P1 — Medium / Low backend, web, Flutter, supply-chain
### Task 6: Remaining backend medium/high reliability
- [ ] Public page/map limits, OTP quota placement, summary fail-closed, reauth/revocation, startup fail-closed, backup marker fix, booking transactions/index catch, Supabase init retry, error-handler 4xx/webhook throttling, complete export, rate limits.
### Task 7: Remaining rules/Flutter medium
- [ ] TLS fallback/pin expiry, disappearing message cleanup, WebView hardening/tokens, RoomCallClient race, CallKit callbacks, phone normalization, release logging, privacy copy/screenshot/localization, FCM listener cleanup, real QR/links, iOS config, status/view cleanup.
### Task 8: Web/Admin UX, legal, console & AI-tell cleanup
- [ ] CSP rollout across admin/buyer/privacy/error pages, admin inline JS externalization/self-host fonts, admin pricing/dead controls, App Links release cert note, PWA SW cache, marketing/legal/Verified badge, accessibility, CSV formula injection, headers/cache, locale consistency.
### Task 9: Supply chain / CI / repo hygiene
- [ ] Upgrade backend deps to fix npm vulnerabilities, align Node engine/runtime 22+, fix Dockerfile, Flutter discontinued/outdated deps & SDK docs, branch protection/action pinning workflow permissions notes, Data Safety/iOS gaps, scrub public PII, remove dead scripts/artifacts, add missing CI tests/version bump, docs refresh.

## Task 10: Final verification, review, deploy
- [ ] Full backend 41-suite + emulator, Flutter analyze + full test, new debug APK, device verification when connected, whole-branch security review, merge/push/deploy, live health/headers/console checks, update audit report with fix status.

## Owner/Blocked Actions (not code)
- Rotate admin TOTP if `.superpowers/livocal_admin_setup/totp_qr.png` was live; remove QR/secret files from workspace (report only; never commit).
- Revoke/rotate stale Azure Speech key in ignored local `backend/.env`.
- Diagnose Render/Cloudflare 429 for backup/digest; fix billing/retention; restore drill.
- Provide Play signing keystore, Play Integrity/App Check registration, release App Links cert; enable App Check enforcement after code.
- Review existing production data/residuals (deleted accounts, phone_index, crypto approvals, email-claim bookings).
