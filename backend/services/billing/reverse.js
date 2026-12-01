/**
 * Reverses a completed recharge in one Firestore transaction.
 *
 * This only moves wallet minutes. A real bKash / Google Play money refund is a
 * separate business action and is never performed here.
 */

export class ReverseError extends Error {
  constructor(code, message, status = 400, extra = {}) {
    super(message);
    this.name = 'ReverseError';
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export async function reverseRecharge({
  firestore,
  rechargeId,
  reason,
  admin = 'admin',
  ip = '',
  now = Date.now(),
}) {
  if (!firestore) {
    throw new ReverseError('unavailable', 'Firestore unavailable', 503);
  }
  const id = String(rechargeId || '').trim();
  const cleanReason = String(reason || '').trim().slice(0, 300);
  if (!id) throw new ReverseError('invalid_recharge', 'Invalid recharge id');
  if (cleanReason.length < 5) {
    throw new ReverseError(
      'invalid_reason',
      'A reason of at least 5 characters is required.'
    );
  }

  const txRef = firestore.collection('recharge_transactions').doc(id);
  const txSnap = await txRef.get();
  if (!txSnap.exists) {
    throw new ReverseError('not_found', 'Recharge not found', 404);
  }
  const tx = txSnap.data() || {};
  if (tx.status === 'refunded' || tx.refundStatus === 'refunded') {
    throw new ReverseError(
      'already_reversed',
      'This recharge is already reversed.',
      409
    );
  }
  const minutes = Number(tx.minutesAdded) || 0;
  if (minutes <= 0) {
    throw new ReverseError(
      'not_paid',
      'Only paid minute credits can be reversed.'
    );
  }
  if (!tx.userId) {
    throw new ReverseError('no_user', 'Recharge has no user id.');
  }

  const nowIso = new Date(now).toISOString();
  const walletRef = firestore
    .collection('users')
    .doc(tx.userId)
    .collection('wallet')
    .doc('current');
  const refundRef = firestore.collection('recharge_refunds').doc(id);

  const result = await firestore.runTransaction(async (transaction) => {
    const freshTx = await transaction.get(txRef);
    if (!freshTx.exists) {
      throw new ReverseError('not_found', 'Recharge not found', 404);
    }
    const data = freshTx.data() || {};
    if (data.status === 'refunded' || data.refundStatus === 'refunded') {
      throw new ReverseError(
        'already_reversed',
        'This recharge is already reversed.',
        409
      );
    }
    const walletSnap = await transaction.get(walletRef);
    const wallet = walletSnap.exists ? walletSnap.data() || {} : {};
    const balance = Number(wallet.balanceMinutes) || 0;
    if (balance < minutes) {
      throw new ReverseError(
        'insufficient_balance',
        `User has only ${balance}m; ${minutes}m cannot be reversed.`,
        409,
        { balanceMinutes: balance, requiredMinutes: minutes }
      );
    }
    const purchased = Number(wallet.totalMinutesPurchased) || 0;
    const newBalance = balance - minutes;
    const newPurchased = Math.max(0, purchased - minutes);

    transaction.set(
      walletRef,
      {
        balanceMinutes: newBalance,
        totalMinutesPurchased: newPurchased,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    transaction.set(
      txRef,
      {
        status: 'refunded',
        refundStatus: 'refunded',
        refundedMinutes: minutes,
        refundedAt: nowIso,
        refundedBy: admin,
        refundReason: cleanReason,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    transaction.set(refundRef, {
      rechargeId: id,
      userId: tx.userId,
      minutes,
      balanceBefore: balance,
      balanceAfter: newBalance,
      reason: cleanReason,
      admin,
      createdAt: nowIso,
    });
    return { minutes, newBalance, userId: tx.userId };
  });

  firestore
    .collection('admin_audit')
    .add({
      action: 'reverse_recharge',
      rechargeId: id,
      userId: result.userId,
      minutes: result.minutes,
      reason: cleanReason,
      admin,
      ip,
      at: nowIso,
      atMs: now,
    })
    .catch(() => {});

  return result;
}
