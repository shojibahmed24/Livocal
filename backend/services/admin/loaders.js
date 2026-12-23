/** Admin feedback/report list loaders with timestamp normalization and sorting. */

export function createAdminLoaders({ getFirestore } = {}) {
  async function loadAdminFeedback(limit = 300) {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return [];
    const feedbackSnap = await firestoreDb
      .collection('feedback')
      .limit(limit)
      .get();
    return feedbackSnap.docs
      .map((doc) => {
        const data = doc.data() || {};
        const phone = String(data.phoneNumber || '');
        const createdAt =
          data.createdAt?.toDate?.().toISOString?.() ||
          (typeof data.createdAt === 'string' ? data.createdAt : '');
        return {
          id: doc.id,
          ...data,
          createdAt,
          phoneMasked: phone.length >= 4 ? `••••${phone.slice(-4)}` : '',
        };
      })
      .sort(
        (a, b) =>
          (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
      );
  }

  async function loadAdminReports(limit = 300) {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return [];
    const snap = await firestoreDb.collection('reports').limit(limit).get();
    return snap.docs
      .map((doc) => {
        const data = doc.data() || {};
        const timestamp =
          data.timestamp?.toDate?.().toISOString?.() ||
          data.createdAt?.toDate?.().toISOString?.() ||
          (typeof data.timestamp === 'string' ? data.timestamp : '') ||
          (typeof data.createdAt === 'string' ? data.createdAt : '');
        return { id: doc.id, ...data, timestamp };
      })
      .sort(
        (a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0)
      );
  }

  return { loadAdminFeedback, loadAdminReports };
}
