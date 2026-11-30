# Google Play Billing — Console Setup & Prices

Last updated: 2026-12-01
Status: code implemented and deployed with `PLAY_BILLING_ENABLED=false`.
The Play Console account, products and service account are still owner tasks.

## Prices (decided)

| Pack | Play product ID | Minutes | Base price (USD) | BDT equivalent |
|---|---|---|---|---|
| Starter | `livocal_minutes_60` | 60 | **$10.00** | ৳1,200 |
| Freelancer Pro | `livocal_minutes_180` | 180 | **$25.00** | ৳3,000 |
| Agency | `livocal_minutes_500` | 500 | **$60.00** | ৳7,200 |

- Product type: **consumable** in-app product (users can buy the same pack
  again after it is consumed).
- Set the USD base price in Play Console; Google auto-converts to other
  countries. The app displays Play's localized `ProductDetails.price`.
- The BDT column matches the existing manual packs and is only a reference.
- The backend credits 60 / 180 / 500 minutes exactly; the client never sends
  the minute amount.

## What only the owner can do

1. Create a **Google Play developer account** for the app
   (`com.livocal.app`) and finish identity verification.
2. Create the three consumable products above with the exact IDs.
3. Set prices (the table above is the starting point).
4. Create the Google Cloud service account and grant Play Console access.
5. Add license testers.
6. Upload the signed AAB to an internal testing track.
7. Run one real purchase per pack.

## Service account (Google Cloud → Play Console)

1. Google Cloud Console → create/select a project.
2. Enable **Google Play Android Developer API**.
3. Create a service account (no project roles needed for this API).
4. Create a JSON key and download it.
5. Play Console → **Users and permissions** → invite the service account
   email → App permissions → grant at least:
   - View financial data, orders and cancellation survey responses
   - Manage orders and subscriptions
6. Play Console → **API access** → confirm the service account is linked.

The JSON can be raw JSON or base64-encoded JSON. It is a secret.

## Render environment (backend)

Set these in the `livocal-relay` service, then redeploy:

```env
PLAY_BILLING_ENABLED=true
GOOGLE_PLAY_PACKAGE_NAME=com.livocal.app
GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=<raw JSON or base64 JSON>
```

Check `https://livocal.app/health`:

```json
"playBillingEnabled": true,
"playBillingConfigured": true
```

If `playBillingConfigured` is false, the JSON is missing, not valid, or is not
a service-account JSON (`type`, `client_email`, `private_key` required).

## App build and internal test

1. Add license testers in Play Console (their Google account emails).
2. Build a signed AAB (requires `android/key.properties` + keystore):

```bash
flutter build appbundle --release \
  --dart-define=PLAY_BILLING_ENABLED=true
```

3. Upload to **Internal testing**, add the testers, install from the opt-in
   link on a tester device.
4. Buy each pack once and confirm:
   - wallet minutes increase by 60 / 180 / 500;
   - `play_purchases/{tokenHash}` is written;
   - a `recharge_transactions` receipt with `Google_Play` appears;
   - the same pack can be bought again (the token was consumed);
   - buying the same pack on a second app account is rejected.

## What not to share

- Do **not** send the service-account JSON, keystore or passwords in chat.
- Paste the JSON directly into Render, or lend the Render Environment tab.
- The package name, product IDs and prices are not secrets.

## Code paths that already work without Play Console

- App flag defaults to false; the Google Play tile is hidden.
- Backend returns `503 PLAY_BILLING_NOT_CONFIGURED` while the flag is off.
- bKash/Nagad, Binance Pay and Crypto USDT flows are unchanged.
- Buyer reschedule/timezone and the rest of the buyer portal do not depend on
  Play Billing.
