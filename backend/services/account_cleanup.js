/**
 * Account-deletion cleanup for secondary records and financial PII.
 * Financial totals are retained for accounting, but direct identifiers are
 * removed and volatile user-scoped records are deleted entirely.
 */

function logError(label, err) {
  console.error(`[AccountDelete] ${label} cleanup failed:`, err?.message || err);
}

export async function purgeAccountRecords({
  firestore,
  uid,
  fieldDelete,
}) {
  const counts = {
    buyers: 0,
    buyerCalls: 0,
    buyerNotifications: 0,
    roomBuyerLinks: 0,
    phoneIndex: 0,
    callSummaries: 0,
    presence: 0,
    deviceFingerprints: 0,
    authPasswords: 0,
    passwordResets: 0,
    rechargeTransactionsAnonymized: 0,
    paymentRequestsAnonymized: 0,
    p2pTransfersAnonymized: 0,
    p2pPaymentsAnonymized: 0,
  };
  const errors = [];
  if (!firestore || !uid) return { counts, errors };

  const deleteValue = fieldDelete || null;
  const nowIso = new Date().toISOString();

  async function deleteDocByPath(collectionName, docId, counterKey) {
    try {
      const ref = firestore.collection(collectionName).doc(docId);
      const snap = await ref.get();
      if (!snap.exists) return;
      await ref.delete();
      counts[counterKey] += 1;
    } catch (err) {
      logError(`${collectionName}/${docId}`, err);
      errors.push(collectionName);
    }
  }

  async function deleteWhere(collectionName, field, counterKey) {
    try {
      const snap = await firestore
        .collection(collectionName)
        .where(field, '==', uid)
        .get();
      for (const doc of snap.docs) {
        await doc.ref.delete();
        counts[counterKey] += 1;
      }
    } catch (err) {
      logError(collectionName, err);
      errors.push(collectionName);
    }
  }

  async function redactWhere(collectionName, field, counterKey, buildPatch) {
    try {
      const snap = await firestore
        .collection(collectionName)
        .where(field, '==', uid)
        .get();
      for (const doc of snap.docs) {
        const patch = buildPatch(doc.data() || {});
        if (patch && Object.keys(patch).length > 0) {
          await doc.ref.update(patch);
        }
        counts[counterKey] += 1;
      }
    } catch (err) {
      logError(collectionName, err);
      errors.push(collectionName);
    }
  }

  // Buyer profiles and saved freelancers subcollection.
  try {
    const buyerRef = firestore.collection('buyers').doc(uid);
    const snap = await buyerRef.get();
    if (snap.exists) {
      if (typeof firestore.recursiveDelete === 'function') {
        await firestore.recursiveDelete(buyerRef);
      } else {
        await buyerRef.delete();
      }
      counts.buyers += 1;
    }
  } catch (err) {
    logError('buyers', err);
    errors.push('buyers');
  }

  await deleteWhere('buyer_calls', 'buyerUid', 'buyerCalls');
  await deleteWhere('buyer_calls', 'hostUid', 'buyerCalls');
  await deleteWhere('buyer_notifications', 'buyerUid', 'buyerNotifications');
  await deleteWhere('room_buyer_links', 'buyerUid', 'roomBuyerLinks');
  await deleteWhere('phone_index', 'uid', 'phoneIndex');
  await deleteWhere('call_summaries', 'callerId', 'callSummaries');
  await deleteWhere('call_summaries', 'calleeId', 'callSummaries');
  await deleteWhere('device_fingerprints', 'firstUid', 'deviceFingerprints');
  await deleteWhere('password_resets', 'uid', 'passwordResets');

  await deleteDocByPath('presence', uid, 'presence');
  await deleteDocByPath('auth_passwords', uid, 'authPasswords');

  const redactPhoneFields = (keys) => {
    const patch = { anonymizedAt: nowIso };
    for (const key of keys) {
      if (deleteValue) patch[key] = deleteValue;
    }
    return patch;
  };

  await redactWhere(
    'recharge_transactions',
    'userId',
    'rechargeTransactionsAnonymized',
    () => ({
      ...redactPhoneFields([
        'userPhone',
        'phone',
        'buyerPhone',
        'idempotencyKey',
      ]),
      userId: 'deleted_user',
    })
  );

  await redactWhere(
    'payment_requests',
    'userId',
    'paymentRequestsAnonymized',
    (data) => {
      const patch = {
        ...redactPhoneFields([
          'userPhone',
          'senderIdentifier',
          'senderPhone',
          'senderCryptoWalletOrBinanceId',
        ]),
        userId: 'deleted_user',
      };
      if (String(data.status || '') === 'pending') {
        patch.status = 'cancelled';
        patch.cancelledReason = 'account_deleted';
      }
      return patch;
    }
  );

  const redactTransfer = (data) => ({
    ...redactPhoneFields(['note', 'senderPhone', 'receiverPhone']),
    fromUserId: data.fromUserId === uid ? 'deleted_user' : data.fromUserId,
    toUserId: data.toUserId === uid ? 'deleted_user' : data.toUserId,
  });
  await redactWhere(
    'p2p_transfers',
    'fromUserId',
    'p2pTransfersAnonymized',
    redactTransfer
  );
  await redactWhere(
    'p2p_transfers',
    'toUserId',
    'p2pTransfersAnonymized',
    redactTransfer
  );

  const redactP2pPayment = (data) => ({
    ...redactPhoneFields([
      'senderName',
      'recipientName',
      'senderPhone',
      'recipientPhone',
      'senderIdentifier',
      'recipientIdentifier',
      'note',
      'adminNote',
    ]),
    senderId: data.senderId === uid ? 'deleted_user' : data.senderId,
    recipientId: data.recipientId === uid ? 'deleted_user' : data.recipientId,
  });
  await redactWhere(
    'p2p_payments',
    'senderId',
    'p2pPaymentsAnonymized',
    redactP2pPayment
  );
  await redactWhere(
    'p2p_payments',
    'recipientId',
    'p2pPaymentsAnonymized',
    redactP2pPayment
  );

  return { counts, errors };
}
