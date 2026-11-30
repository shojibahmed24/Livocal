# Google Play Billing — Minute Packs — Design

Date: 2026-11-30
Status: Implemented behind flags (2026-12-01). Live purchase test waits on the
Play Console account; the server endpoint returns 503
`PLAY_BILLING_NOT_CONFIGURED` while `PLAY_BILLING_ENABLED=false`.
Repo: `C:\dev\livocal-freelancer`
Branch: `feat/play-billing` (from `feat/freelancer`)
Backend deploy branch: `main` (Render)

## Intent

Let Android users buy translation-minute packs with Google Play Billing, with
the server — not the client — deciding how many minutes are credited. The Play
Console account does not exist yet, so everything must ship behind a flag and
be testable with a mocked Google Play API.

## Goals

- Add Google Play as a fourth payment method in the existing Minute Recharge
  sheet, next to bKash/Nagad, Binance Pay and Crypto USDT.
- Keep the three official packs and their minute counts unchanged:
  `starter_60` (60), `pro_180` (180), `agency_500` (500).
- Verify every purchase server-side with the Google Play Developer API before
  crediting minutes; consume the purchase only after the credit commits.
- Make replay safe: the same purchase token can never credit twice.
- Keep the manual payment flow byte-for-byte unchanged when Play is disabled.

## Non-goals

- Creating Play Console products, prices or a service account.
- Subscription billing (packs are consumable one-time products).
- Automatic refund/chargeback clawback. Play refunds are handled by Google;
  a future task can reverse credits from `recharge_transactions`.
- iOS/App Store billing.

## Constraints

- Play Console account and product IDs do not exist yet.
- No real purchase can be tested without a license tester and products.
- Client flag `PLAY_BILLING_ENABLED` is already a `--dart-define`, default off.
- Backend secrets (service account JSON) stay in Render env; never in code,
  chat or files.
- Backend package name: `com.livocal.app`.
- `google-auth-library@9` is already a backend dependency; no new package.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. Fourth tile inside the existing recharge sheet** | Reuses pack selection, promo, wallet refresh and layout; one new conditional branch in a large file | **Chosen** |
| B. Separate "Play Store" purchase screen | Cleaner file, but duplicates pack selection and splits the buy-minutes flow | Rejected |
| C. Server-created Play orders | Not applicable: Play consumables must be launched by the client Billing Library | Rejected |

## Design

### Product mapping

| App pack | Play product ID | Minutes |
|---|---|---|
| `starter_60` | `livocal_minutes_60` | 60 |
| `pro_180` | `livocal_minutes_180` | 180 |
| `agency_500` | `livocal_minutes_500` | 500 |

Play product IDs are consumable in-app products. The displayed price comes from
`ProductDetails.price` (localized by Play); there is no hardcoded USD price in
the Play path. The existing scaffold's `livocal_minutes_150/400` IDs are
replaced by this table.

### Client

- `lib/shared/services/play_billing_service.dart`:
  - `PlayPack` value type (`packId`, `productId`, `minutes`).
  - `PlayPacks.all` constant list and `PlayPacks.byProductId()`.
  - `loadProducts()` maps Play products to `PlayPack` plus `ProductDetails`.
  - `buy()` unchanged; `listen()` unchanged.
- `lib/features/calls/views/widgets/minute_recharge_sheet.dart`:
  - Add a "Google Play" tile only when `PlayBillingService.enabled` and
    `isAvailable()` and at least one product loaded.
  - When selected: hide manual sender/transaction fields and the manual
    instructions box; show the selected pack's Play-localized price and a
    "Buy with Google Play" primary button.
  - On `PurchaseStatus.purchased`, call the backend verify endpoint; only
    after a `200` refresh the wallet and show success. On `pending`, show a
    pending message without crediting. On `canceled`/`error`, show an error.
  - The existing manual submit path is untouched.
- `lib/shared/repositories/wallet_repository.dart`:
  - `Future<PlayVerifyResult> verifyPlayPurchase({required String productId,
    required String purchaseToken})` — Bearer ID token + App Check header,
    posts to `AppConfig.walletPlayVerifyUrl`.
- `lib/shared/constants/app_config.dart`: add `walletPlayVerifyUrl`.

### Server

- New `backend/services/billing/play.js`:
  - `PLAY_PRODUCTS` map (productId → packId/minutes).
  - `playBillingConfig()` reads `PLAY_BILLING_ENABLED`,
    `GOOGLE_PLAY_PACKAGE_NAME`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`.
  - `playBillingConfigured()` / `playBillingEnabled()`.
  - `purchaseDocId(purchaseToken)` → SHA-256 hex, used as the idempotency key.
  - `verifyPlayProductPurchase({ productId, purchaseToken, fetchImpl, authImpl })`:
    obtains an access token with `google-auth-library` (`JWT` or
    `GoogleAuth`), calls
    `GET https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{package}/purchases/products/{productId}/tokens/{token}`,
    validates `purchaseState === 0`, `consumptionState === 0` (not yet
    consumed) and the product mapping; returns a normalized result
    `{ ok, packId, minutes, orderId, purchaseState, consumptionState, reason }`.
  - `consumePlayProduct({ productId, purchaseToken, fetchImpl, authImpl })`:
    POST `.../tokens/{token}:consume`; best-effort after credit.
  - Injectable `fetchImpl`/`authImpl` make tests hermetic.
- New route `POST /api/wallet/play/verify` in `backend/server.js`:
  - `authenticateRequest`.
  - 503 `PLAY_BILLING_NOT_CONFIGURED` when disabled/unconfigured.
  - Body `{ productId, purchaseToken }`; length caps.
  - Verify with Google, then a Firestore transaction:
    - read `play_purchases/{tokenHash}`; if exists → return
      `{ success: true, alreadyCredited: true, minutes: <stored> }`.
    - read wallet, add minutes, update `totalMinutesPurchased`.
    - write `play_purchases/{tokenHash}` with uid, productId, orderId,
      minutes, purchaseTokenHash, creditedAt, source `google_play`.
    - write `recharge_transactions/{tx_play_<tokenHash>}` with paymentMethod
      `Google_Play`, amount from Play price if available (else 0), currency,
      status `completed`.
  - After the transaction commits, call consume. Consume failure is logged but
    does not un-credit; the token record prevents a second credit, and Play
    will auto-refund un-consumed purchases (documented risk).
  - Health adds `playBillingEnabled` and `playBillingConfigured` booleans only.

### Environment

```env
PLAY_BILLING_ENABLED=false
GOOGLE_PLAY_PACKAGE_NAME=com.livocal.app
GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=   # secret, Render only
```

App build: `--dart-define=PLAY_BILLING_ENABLED=true` only after products exist.

### Tests

- `backend/scripts/test_play_billing.js` (plain assert style, `npm run
  test:play`):
  - product mapping and unknown product rejection;
  - valid purchase → `ok` with minutes;
  - pending purchase (`purchaseState: 1`) rejected;
  - already consumed (`consumptionState: 1`) rejected;
  - Google 401/404/500 → safe failure reason, no credit;
  - `purchaseDocId` is stable and token-specific;
  - disabled/unconfigured config reports false.
- Flutter:
  - `test/unit/play_billing_packs_test.dart` for `PlayPacks` mapping.
  - `flutter analyze` and the full `flutter test` suite.
- No real Play purchase test until Play Console + license tester exist.

## Rollout

1. Merge backend to `main`; Render deploys with `PLAY_BILLING_ENABLED=false`
   (endpoint returns 503; old flows unchanged).
2. When Play Console exists: create the three consumable products, link a
   service account with Play Developer API access, set the two env values,
   flip `PLAY_BILLING_ENABLED=true`.
3. Build the app with `--dart-define=PLAY_BILLING_ENABLED=true`, add license
   testers, run one real purchase per pack, confirm credit + consume + receipt.
4. Only then remove the flag for production builds.

## Play Console follow-ups (owner)

1. Create a Google Play developer account for `com.livocal.app`.
2. Create three **consumable** in-app products with these exact IDs:
   - `livocal_minutes_60` — 60 minutes
   - `livocal_minutes_180` — 180 minutes
   - `livocal_minutes_500` — 500 minutes
3. Set prices per country in Play Console. The app shows Play's localized
   `ProductDetails.price`; no price is hardcoded in the Play path.
4. Create a Google Cloud service account, enable the **Google Play Android
   Developer API**, grant the service account access in Play Console
   (Users & permissions → API access), and download its JSON key.
5. In Render set `GOOGLE_PLAY_PACKAGE_NAME=com.livocal.app`,
   `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=<raw or base64 JSON>`, then
   `PLAY_BILLING_ENABLED=true`; redeploy and confirm
   `/health` shows `playBillingConfigured=true`.
6. Add license testers, build with
   `--dart-define=PLAY_BILLING_ENABLED=true`, and buy each pack once.
   Confirm: wallet minutes increase, `play_purchases` record written,
   `recharge_transactions` receipt appears, and the product becomes
   re-purchasable (consumed).
7. Only then ship a production build with the flag on.

Known limit: Play's product endpoint does not return the localized amount, so
the ledger stores the official USD list price (`priceUsdt`) for receipts while
Play charges the local price. A future task can store the actual amount from
Play's order details if needed.
