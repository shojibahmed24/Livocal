import crypto from 'node:crypto';
import { creditPlayPurchase } from './credit.js';
import {
  consumePlayProduct,
  playProductFor,
  purchaseDocId,
  verifyPlayProductPurchase,
} from './play.js';

/**
 * Verify a Google Play purchase, credit it exactly once, and consume it.
 *
 * The route delegates here so the replay/concurrency path can be tested with
 * an injected Firestore, verifier and consumer. Returns `{ status, body }`.
 */
export async function verifyPlayPurchase({
  firestore,
  uid,
  userPhone = '',
  productId,
  purchaseToken,
  packs = null,
  verifyPurchase = verifyPlayProductPurchase,
  consumePurchase = consumePlayProduct,
  creditPurchase = creditPlayPurchase,
}) {
  const product = playProductFor(productId, packs);
  if (!product) {
    return { status: 400, body: { error: 'UNKNOWN_PRODUCT' } };
  }
  if (!purchaseToken) {
    return { status: 400, body: { error: 'INVALID_PURCHASE_TOKEN' } };
  }

  const tokenHash = purchaseDocId(purchaseToken);

  // Fast replay path; the transaction in creditPlayPurchase is the real lock.
  const existing = await firestore
    .collection('play_purchases')
    .doc(tokenHash)
    .get();
  if (existing.exists) {
    const data = existing.data() || {};
    if (data.uid && data.uid !== uid) {
      return {
        status: 409,
        body: { error: 'PURCHASE_OWNED_BY_ANOTHER_ACCOUNT' },
      };
    }
    // Retry consume: a previous credit may have committed while the consume
    // call failed. Play keeps the token owned until this succeeds.
    const consumed = await consumePurchase({
      productId: String(data.productId || productId),
      purchaseToken,
    });
    if (!consumed) {
      console.warn(
        '[Play Billing] consume retry failed for',
        tokenHash.slice(0, 12)
      );
    }
    return {
      status: 200,
      body: {
        success: true,
        alreadyCredited: true,
        minutes: Number(data.minutes) || 0,
        balance: Number(data.balanceAfter) || 0,
        purchaseTokenHash: tokenHash,
      },
    };
  }

  // The app passes a SHA-256 of its Firebase UID as the Play account id. A
  // purchase made under another app account cannot be credited here.
  const expectedAccountId = crypto
    .createHash('sha256')
    .update(String(uid))
    .digest('hex');
  const verified = await verifyPurchase({
    productId,
    purchaseToken,
    expectedAccountId,
    packs,
  });
  if (!verified.ok) {
    return {
      status: 400,
      body: { error: 'PLAY_PURCHASE_INVALID', reason: verified.reason },
    };
  }

  const credit = await creditPurchase({
    firestore,
    uid,
    userPhone,
    productId,
    packId: product.packId,
    minutes: product.minutes,
    orderId: verified.orderId,
    purchaseTokenHash: tokenHash,
    priceUsdt: product.priceUsdt,
  });

  // The transaction is the race-safe lock: a concurrent request may have
  // credited first. Never report another account's purchase as this user's.
  if (credit.already && credit.ownerUid && credit.ownerUid !== uid) {
    return {
      status: 409,
      body: { error: 'PURCHASE_OWNED_BY_ANOTHER_ACCOUNT' },
    };
  }

  // Consume after the credit commits, and retry on replays so a transient
  // Google failure does not leave the product stuck as owned.
  const consumed = await consumePurchase({
    productId: String(credit.productId || productId),
    purchaseToken,
  });
  if (!consumed) {
    console.warn(
      '[Play Billing] consume failed for',
      tokenHash.slice(0, 12)
    );
  }

  return {
    status: 200,
    body: {
      success: true,
      alreadyCredited: credit.already,
      minutes: credit.minutes,
      balance: credit.balance,
      purchaseTokenHash: tokenHash,
    },
  };
}
