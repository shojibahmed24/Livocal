const COLLECTION = 'buyer_notifications';

export async function createBuyerNotification(
  firestore,
  {
    buyerUid,
    type,
    titleKey,
    bodyKey,
    params = {},
    link = '/buyer',
    dedupeKey = '',
  }
) {
  if (!firestore || !buyerUid) return null;
  if (dedupeKey) {
    try {
      const existing = await firestore
        .collection(COLLECTION)
        .where('dedupeKey', '==', dedupeKey)
        .limit(1)
        .get();
      if (!existing.empty) return null;
    } catch (err) {
      console.error('[BuyerNotifications] dedupe lookup failed:', err?.message || err);
    }
  }
  const ref = firestore.collection(COLLECTION).doc();
  await ref.set({
    id: ref.id,
    buyerUid,
    type: type || 'generic',
    titleKey,
    bodyKey,
    params,
    link,
    dedupeKey,
    read: false,
    createdAt: new Date().toISOString(),
  });
  return ref.id;
}

export async function listBuyerNotifications(firestore, uid, limit = 50) {
  if (!firestore || !uid) return [];
  try {
    const snap = await firestore
      .collection(COLLECTION)
      .where('buyerUid', '==', uid)
      .limit(limit)
      .get();
    return snap.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() || {}) }))
      .sort(
        (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
      );
  } catch (_) {
    return [];
  }
}

export async function markBuyerNotificationsRead(firestore, uid) {
  if (!firestore || !uid) return 0;
  try {
    const snap = await firestore
      .collection(COLLECTION)
      .where('buyerUid', '==', uid)
      .limit(100)
      .get();
    const unread = snap.docs.filter((doc) => doc.data()?.read !== true);
    if (unread.length === 0) return 0;
    const batch = firestore.batch();
    unread.forEach((doc) => batch.update(doc.ref, { read: true }));
    await batch.commit();
    return unread.length;
  } catch (_) {
    return 0;
  }
}

export async function countUnreadBuyerNotifications(firestore, uid) {
  if (!firestore || !uid) return 0;
  try {
    const snap = await firestore
      .collection(COLLECTION)
      .where('buyerUid', '==', uid)
      .limit(100)
      .get();
    return snap.docs.filter((doc) => doc.data()?.read !== true).length;
  } catch (_) {
    return 0;
  }
}
