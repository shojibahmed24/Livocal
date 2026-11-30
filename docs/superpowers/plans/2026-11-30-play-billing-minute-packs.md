# Google Play Billing — Minute Packs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sell the three official minute packs through Google Play Billing with server-side receipt verification, idempotent crediting and a client flow that stays hidden until Play products exist.

**Architecture:** A pure backend module verifies a Play product purchase with the Android Publisher API and maps the product ID to fixed minutes. A second module credits the wallet in one Firestore transaction keyed by the purchase-token hash, then the route consumes the purchase. The Flutter sheet adds a flag-gated Google Play tile that sends the token to the backend and refreshes the wallet only after a 200.

**Tech Stack:** Node 20 + Express 5 + firebase-admin + `google-auth-library` (already installed); Flutter + Riverpod + `in_app_purchase` (already installed).

**Spec:** `docs/superpowers/specs/2026-11-30-play-billing-minute-packs-design.md`

## Global Constraints

- Package name is `com.livocal.app`.
- Product IDs: `livocal_minutes_60`, `livocal_minutes_180`, `livocal_minutes_500` (consumables).
- Minutes are fixed server-side: 60, 180, 500. Never trust client minutes.
- `PLAY_BILLING_ENABLED` defaults to false on both app and server.
- Service account JSON is a secret; never log it, commit it, or return it from health.
- Do not change the existing bKash/Nagad, Binance Pay or Crypto USDT paths.
- Backend test style is plain `assert` scripts (see `backend/scripts/test_buyer_portal.js`).
- App tests live in `test/unit/`; run `flutter analyze` and `flutter test`.

## Review Focus

- A replayed purchase token must never credit twice (the Firestore record is the lock).
- A tampered `productId` must be rejected; minutes come from the server map.
- Billing disabled or unconfigured must leave the manual recharge flow untouched.
- Verification success followed by a failed credit must not consume the purchase.
- Pending/canceled purchases must not credit and must not leave the button spinning forever.

---

### Task 1: Play verification module

**Files:**
- Create: `backend/services/billing/play.js`
- Create: `backend/scripts/test_play_billing.js`
- Modify: `backend/package.json` (add `"test:play": "node scripts/test_play_billing.js"`)

**Interfaces:**
- Produces: `PLAY_PRODUCTS`, `playProductFor(productId)`, `playBillingConfig()`, `playBillingConfigured()`, `playBillingEnabled()`, `purchaseDocId(token)`, `verifyPlayProductPurchase(opts)`, `consumePlayProduct(opts)`.
- `verifyPlayProductPurchase({ productId, purchaseToken, fetchImpl = fetch, accessTokenProvider = getPlayAccessToken, config = playBillingConfig() })` returns `{ ok: true, packId, minutes, orderId }` or `{ ok: false, reason }`.

- [ ] **Step 1: Write the failing test**

```js
import assert from 'node:assert/strict';
process.env.PLAY_BILLING_ENABLED = 'true';
process.env.GOOGLE_PLAY_PACKAGE_NAME = 'com.livocal.app';
process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = JSON.stringify({
  client_email: 'test@example.com',
  private_key: 'fake',
});
const {
  PLAY_PRODUCTS, playProductFor, playBillingConfigured, purchaseDocId,
  verifyPlayProductPurchase, consumePlayProduct,
} = await import('../services/billing/play.js');

let passed = 0;
async function test(name, fn) { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }

await test('maps only the three official products', async () => {
  assert.equal(playProductFor('livocal_minutes_60').minutes, 60);
  assert.equal(playProductFor('livocal_minutes_180').minutes, 180);
  assert.equal(playProductFor('livocal_minutes_500').minutes, 500);
  assert.equal(playProductFor('livocal_minutes_150'), null);
  assert.equal(Object.keys(PLAY_PRODUCTS).length, 3);
});

await test('configured requires enabled plus parseable service account', async () => {
  assert.equal(playBillingConfigured(), true);
  process.env.PLAY_BILLING_ENABLED = 'false';
  assert.equal(playBillingConfigured(), false);
  process.env.PLAY_BILLING_ENABLED = 'true';
});

await test('purchase doc id is stable and token-specific', async () => {
  assert.equal(purchaseDocId('abc'), purchaseDocId('abc'));
  assert.notEqual(purchaseDocId('abc'), purchaseDocId('abcd'));
  assert.match(purchaseDocId('abc'), /^[a-f0-9]{64}$/);
});

const okFetch = (body, status = 200) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const access = async () => 'fake-token';

await test('valid purchase returns pack minutes', async () => {
  const result = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_180', purchaseToken: 'tok',
    fetchImpl: okFetch({ purchaseState: 0, consumptionState: 0, orderId: 'GPA.1' }),
    accessTokenProvider: access,
  });
  assert.deepEqual(result, { ok: true, packId: 'pro_180', minutes: 180, orderId: 'GPA.1' });
});

await test('pending and consumed purchases are rejected', async () => {
  const pending = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60', purchaseToken: 'tok',
    fetchImpl: okFetch({ purchaseState: 2, consumptionState: 0 }),
    accessTokenProvider: access,
  });
  assert.equal(pending.ok, false);
  assert.equal(pending.reason, 'not_purchased');
  const consumed = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60', purchaseToken: 'tok',
    fetchImpl: okFetch({ purchaseState: 0, consumptionState: 1 }),
    accessTokenProvider: access,
  });
  assert.equal(consumed.reason, 'already_consumed');
});

await test('unknown product and Google errors fail closed', async () => {
  const unknown = await verifyPlayProductPurchase({
    productId: 'nope', purchaseToken: 'tok', fetchImpl: okFetch({}), accessTokenProvider: access,
  });
  assert.equal(unknown.reason, 'unknown_product');
  const denied = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60', purchaseToken: 'tok', fetchImpl: okFetch({}, 401),
    accessTokenProvider: access,
  });
  assert.equal(denied.reason, 'google_401');
  const network = await verifyPlayProductPurchase({
    productId: 'livocal_minutes_60', purchaseToken: 'tok',
    fetchImpl: async () => { throw new Error('down'); }, accessTokenProvider: access,
  });
  assert.equal(network.reason, 'network_error');
});

await test('consume succeeds only on 2xx', async () => {
  assert.equal(await consumePlayProduct({
    productId: 'livocal_minutes_60', purchaseToken: 'tok',
    fetchImpl: okFetch({}, 204), accessTokenProvider: access,
  }), true);
  assert.equal(await consumePlayProduct({
    productId: 'livocal_minutes_60', purchaseToken: 'tok',
    fetchImpl: okFetch({}, 500), accessTokenProvider: access,
  }), false);
});

console.log(`\n${passed} checks passed`);
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npm --prefix backend run test:play`
Expected: `ERR_MODULE_NOT_FOUND` for `services/billing/play.js`.

- [ ] **Step 3: Implement `backend/services/billing/play.js`**

Implementation notes: import `crypto` and `GoogleAuth` from `google-auth-library`; parse the service account as raw JSON or base64; cache the auth client; URL-encode the package, product and token; return `network_error` on fetch throw; `consumePlayProduct` posts to `.../tokens/{token}:consume`.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npm --prefix backend run test:play`
Expected: `6 checks passed` (or the final count printed).

- [ ] **Step 5: Commit**

```bash
git add backend/services/billing/play.js backend/scripts/test_play_billing.js backend/package.json
git commit -m "feat(billing): verify Google Play product purchases"
```

---

### Task 2: Idempotent credit, route and health

**Files:**
- Create: `backend/services/billing/credit.js`
- Modify: `backend/server.js` (import, limiter, route, health)
- Modify: `backend/.env.example`
- Modify: `backend/scripts/test_play_billing.js` (credit tests)

**Interfaces:**
- Produces: `creditPlayPurchase({ firestore, uid, productId, packId, minutes, orderId, purchaseTokenHash, priceUsdt, nowIso })` → `{ already, minutes, balance }`.
- Route: `POST /api/wallet/play/verify`, body `{ productId, purchaseToken }`, auth Bearer, returns `{ success, minutes, balance, alreadyCredited }`.

- [ ] **Step 1: Add failing credit tests**

Append to `test_play_billing.js` a fake Firestore (path map + `runTransaction`) and assert: first credit adds 60 and writes `play_purchases/<hash>`; replay returns `already: true` and keeps 60; a second different hash adds 180 and reaches 240.

- [ ] **Step 2: Run and confirm failure**

Run: `npm --prefix backend run test:play`
Expected: module-not-found for `services/billing/credit.js`.

- [ ] **Step 3: Implement `credit.js`**

Inside one `runTransaction`: read `play_purchases/{hash}`; if it exists return `{ already: true, minutes: stored }`; read `users/{uid}/wallet/current`; add `minutes` to `balanceMinutes` and `totalMinutesPurchased`; set `play_purchases/{hash}` and `recharge_transactions/tx_play_{hash}` with `paymentMethod: 'Google_Play'`, `currency: 'USD'`, `amountPaid: priceUsdt`, `status: 'completed'`; return the new balance.

- [ ] **Step 4: Wire the route and health**

Import the modules; add `playVerifyLimiter = makeUserLimiter({ windowMs: 60*60*1000, max: 20, message: 'Too many Play purchase verifications.' })`; add the route before `/api/wallet/deduct-minute`; check `firestoreDb`, `playBillingConfigured()`, input caps (product ≤ 64, token ≤ 4096), unknown product, existing record fast-path, verify, credit, then best-effort `consumePlayProduct`. Add `playBillingEnabled: playBillingEnabled()` and `playBillingConfigured: playBillingConfigured()` to `/health`.

- [ ] **Step 5: Verify**

Run: `node --check backend/server.js`, `node --check backend/services/billing/credit.js`, `npm --prefix backend run test:play`.
Expected: clean checks and all tests pass.

- [ ] **Step 6: Commit**

```bash
git add backend/services/billing/credit.js backend/server.js backend/.env.example backend/scripts/test_play_billing.js
git commit -m "feat(billing): credit Play purchases idempotently"
```

---

### Task 3: App pack map and service

**Files:**
- Create: `lib/shared/services/play_packs.dart`
- Create: `test/unit/play_billing_packs_test.dart`
- Modify: `lib/shared/services/play_billing_service.dart`

**Interfaces:**
- Produces: `PlayPack { packId, productId, minutes }`, `PlayPacks.all`, `PlayPacks.byProductId(id)`, `PlayPacks.byPackId(id)`.
- `PlayBillingService.productIds` becomes `PlayPacks.all.map(...).toSet()`.
- `PlayBillingService.listen` changes to `void listen(Future<bool> Function(PurchaseDetails) onVerify, {void Function(PurchaseDetails)? onStatus})` and completes a purchase only when `onVerify` returns true.

- [ ] **Step 1: Write the failing test**

```dart
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/services/play_packs.dart';

void main() {
  test('maps the three official packs', () {
    expect(PlayPacks.byProductId('livocal_minutes_60')?.packId, 'starter_60');
    expect(PlayPacks.byProductId('livocal_minutes_180')?.minutes, 180);
    expect(PlayPacks.byProductId('livocal_minutes_500')?.packId, 'agency_500');
    expect(PlayPacks.byPackId('pro_180')?.productId, 'livocal_minutes_180');
    expect(PlayPacks.all.length, 3);
  });

  test('unknown ids return null', () {
    expect(PlayPacks.byProductId('livocal_minutes_150'), isNull);
    expect(PlayPacks.byPackId('nope'), isNull);
  });
}
```

- [ ] **Step 2: Run it and confirm failure**

Run: `flutter test test/unit/play_billing_packs_test.dart`
Expected: `Target of URI doesn't exist` for `play_packs.dart`.

- [ ] **Step 3: Implement `play_packs.dart` and update the service**

Replace the scaffold product IDs with the map; keep `enabled`, `isAvailable`, `loadProducts`, `buy`; change `listen` to the new signature.

- [ ] **Step 4: Run the test and analyze**

Run: `flutter test test/unit/play_billing_packs_test.dart`, `flutter analyze`
Expected: pass; no new errors.

- [ ] **Step 5: Commit**

```bash
git add lib/shared/services/play_packs.dart lib/shared/services/play_billing_service.dart test/unit/play_billing_packs_test.dart
git commit -m "feat(billing): map Play products to minute packs"
```

---

### Task 4: App verification client

**Files:**
- Modify: `lib/shared/constants/app_config.dart`
- Modify: `lib/shared/repositories/wallet_repository.dart`
- Create: `test/unit/play_verify_result_test.dart`

**Interfaces:**
- Produces: `PlayVerifyResult { success, alreadyCredited, minutes, message }` and `WalletRepository.verifyPlayPurchase({ required String productId, required String purchaseToken })`.
- `AppConfig.walletPlayVerifyUrl` = `$relayHttpBaseUrl/api/wallet/play/verify`.

- [ ] **Step 1: Write the failing parser test**

```dart
import 'package:flutter_test/flutter_test.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';

void main() {
  test('parses a credited response', () {
    final r = PlayVerifyResult.fromJson({'success': true, 'minutes': 180, 'balance': 240});
    expect(r.success, true);
    expect(r.minutes, 180);
  });
  test('parses an error response', () {
    final r = PlayVerifyResult.fromJson({'error': 'PLAY_BILLING_NOT_CONFIGURED'});
    expect(r.success, false);
    expect(r.message, contains('PLAY_BILLING_NOT_CONFIGURED'));
  });
}
```

- [ ] **Step 2: Run it and confirm failure**

Run: `flutter test test/unit/play_verify_result_test.dart`
Expected: `PlayVerifyResult` is not defined.

- [ ] **Step 3: Implement the result type and HTTP call**

Post `{productId, purchaseToken}` with Bearer ID token and App Check header, 15-second timeout; parse 200 into success, non-200 into a failure with the server's `error`/`message`.

- [ ] **Step 4: Run test and analyze**

Run: `flutter test test/unit/play_verify_result_test.dart`, `flutter analyze`
Expected: pass; no new errors.

- [ ] **Step 5: Commit**

```bash
git add lib/shared/constants/app_config.dart lib/shared/repositories/wallet_repository.dart test/unit/play_verify_result_test.dart
git commit -m "feat(billing): verify Play purchases from the app"
```

---

### Task 5: Recharge sheet Google Play flow

**Files:**
- Modify: `lib/features/calls/views/widgets/minute_recharge_sheet.dart`

**Interfaces:**
- Consumes: `PlayBillingService`, `PlayPacks`, `WalletRepository.verifyPlayPurchase`.
- Adds a full-width Google Play tile only when `PlayBillingService.enabled && _playAvailable && _playProducts.isNotEmpty`.

- [ ] **Step 1: Add Play state and lifecycle**

In `initState`, if `PlayBillingService.enabled`, call `_initPlayBilling()` and `_playBilling.listen(_onPlayPurchase, onStatus: _onPlayStatus)`; in `dispose`, call `_playBilling.dispose()`. Store `Map<String, ProductDetails> _playProducts`, `bool _playAvailable`, `bool _playLoading`.

- [ ] **Step 2: Add the tile and the Play box**

Add a full-width tile below the existing three payment tiles. When Google Play is selected, replace the manual instructions/fields with a Play box showing the pack's localized `ProductDetails.price`, a short "you will be charged by Google Play" line, and the pack minutes. Hide the manual box with `if (_selectedPaymentMethod != 'Google Play')` around the existing container; add the Play box with `if (_selectedPaymentMethod == 'Google Play')`.

- [ ] **Step 3: Change the primary button**

When Google Play is selected, label it `Buy with Google Play`, call `_processPlayPurchase`; otherwise keep the existing label and `_processRecharge`. Disable while `_isProcessing`.

- [ ] **Step 4: Implement the purchase flow**

`_processPlayPurchase` finds the `ProductDetails` for `_selectedPackId`, sets `_isProcessing`, calls `_playBilling.buy(product)`, and resets on false. `_onPlayStatus` handles pending/canceled/error (message + reset). `_onPlayPurchase` posts the token to the backend; on success call `widget.onRecharged`, pop the sheet and show success; return true only on success so the service completes the purchase.

- [ ] **Step 5: Verify**

Run: `flutter analyze`, `flutter test`.
Expected: analyze clean; all tests pass. Note: no real purchase can be tested without Play Console.

- [ ] **Step 6: Commit**

```bash
git add lib/features/calls/views/widgets/minute_recharge_sheet.dart
git commit -m "feat(billing): buy minute packs with Google Play"
```

---

### Task 6: Final verification and docs

- [ ] **Step 1: Run everything**

```bash
node --check backend/server.js
node --check backend/services/billing/play.js
node --check backend/services/billing/credit.js
npm --prefix backend run test:play
npm --prefix backend run test:admin
npm --prefix backend run test:buyer
flutter analyze
flutter test
```

Expected: node checks clean; `test:play` all pass; admin 11/11; buyer 4/4; analyze 0 errors/0 warnings; flutter tests all pass.

- [ ] **Step 2: Update the spec status** to implemented (flag off) and list the exact Play Console follow-ups.

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-11-30-play-billing-minute-packs-design.md
git commit -m "docs(billing): record Play Console rollout steps"
```
