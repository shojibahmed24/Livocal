/**
 * Credit a verified Google Play purchase exactly once.
 *
 * The purchase-token hash is the Firestore document id, so a replay (client
 * retry, double tap, two server instances) reads the record inside the same
 * transaction and returns the original result instead of adding minutes again.
 */
export async function creditPlayPurchase({
  firestore,
  uid,
  userPhone = '',
  productId,
  packId,
  minutes,
  orderId = '',
  purchaseTokenHash,
  priceUsdt = 0,
  nowIso = new Date().toISOString(),
}) {
  if (!firestore) throw new Error('FIRESTORE_UNAVAILABLE');
  if (!uid || !purchaseTokenHash || !Number.isFinite(minutes) || minutes <= 0) {
    throw new Error('INVALID_CREDIT_INPUT');
  }

  const recordRef = firestore
    .collection('play_purchases')
    .doc(purchaseTokenHash);
  const walletRef = firestore
    .collection('users')
    .doc(uid)
    .collection('wallet')
    .doc('current');
  const ledgerRef = firestore
    .collection('recharge_transactions')
    .doc(`tx_play_${purchaseTokenHash}`);

  let result = { already: false, minutes: 0, balance: 0 };

  await firestore.runTransaction(async (transaction) => {
    const existing = await transaction.get(recordRef);
    if (existing.exists) {
      const data = existing.data() || {};
      result = {
        already: true,
        minutes: Number(data.minutes) || 0,
        balance: Number(data.balanceAfter) || 0,
        ownerUid: String(data.uid || ''),
        productId: String(data.productId || ''),
      };
      return;
    }

    const walletDoc = await transaction.get(walletRef);
    const wallet = walletDoc.exists ? walletDoc.data() || {} : {};
    const newBalance = Number(wallet.balanceMinutes || 0) + minutes;
    const newPurchased = Number(wallet.totalMinutesPurchased || 0) + minutes;

    transaction.set(
      walletRef,
      {
        ...wallet,
        balanceMinutes: newBalance,
        totalMinutesPurchased: newPurchased,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    transaction.set(recordRef, {
      uid,
      productId,
      packId,
      minutes,
      orderId: String(orderId || ''),
      purchaseTokenHash,
      priceUsdt: Number(priceUsdt) || 0,
      source: 'google_play',
      balanceAfter: newBalance,
      creditedAt: nowIso,
    });

    transaction.set(ledgerRef, {
      transactionId: `tx_play_${purchaseTokenHash}`,
      userId: uid,
      userPhone,
      packId,
      minutesAdded: minutes,
      amountPaid: Number(priceUsdt) || 0,
      currency: 'USD',
      paymentMethod: 'Google_Play',
      orderId: String(orderId || ''),
      status: 'completed',
      createdAt: nowIso,
    });

    result = {
      already: false,
      minutes,
      balance: newBalance,
      ownerUid: uid,
      productId,
    };
  });

  return result;
}
