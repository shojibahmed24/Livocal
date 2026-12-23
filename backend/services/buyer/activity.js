/** Buyer portal booking, receipt, saved-freelancer and support data loaders. */

import { dateIso, dateValue } from './formatting.js';

export function createBuyerActivityService({ getFirestore } = {}) {
  async function hostSnapshot(hostUid) {
    const firestoreDb = getFirestore();
    try {
      const snap = await firestoreDb.collection('profiles').doc(hostUid).get();
      if (!snap.exists) return { hostName: 'Freelancer', hostSlug: '' };
      const p = snap.data() || {};
      return {
        hostName: p.displayName || 'Freelancer',
        hostSlug: p.slug || p.username || '',
      };
    } catch (_) {
      return { hostName: 'Freelancer', hostSlug: '' };
    }
  }

  async function hydrateBookings(rows) {
    const cache = new Map();
    const out = [];
    for (const row of rows) {
      const booking = { ...row };
      if (booking.hostUid) {
        if (!cache.has(booking.hostUid)) {
          cache.set(booking.hostUid, await hostSnapshot(booking.hostUid));
        }
        const host = cache.get(booking.hostUid);
        booking.hostName = booking.hostName || host.hostName;
        booking.hostSlug = booking.hostSlug || host.hostSlug;
      }
      out.push(booking);
    }
    return out;
  }

  async function listBuyerBookings(uid) {
    const firestoreDb = getFirestore();
    const snap = await firestoreDb
      .collection('bookings')
      .where('buyerUid', '==', uid)
      .limit(100)
      .get();
    const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
    rows.sort((a, b) => dateValue(b.startAt) - dateValue(a.startAt));
    return hydrateBookings(rows);
  }

  async function claimBuyerBookings(profile) {
    // Only OTP-verified phone identity may claim guest bookings. Email is
    // user-editable contact text and must never authorise booking access.
    if (!profile?.phoneHash) return 0;
    const firestoreDb = getFirestore();
    const docsById = new Map();
    const snap = await firestoreDb
      .collection('bookings')
      .where('buyerPhoneHash', '==', profile.phoneHash)
      .limit(50)
      .get();
    snap.docs.forEach((doc) => docsById.set(doc.id, doc));
    const batch = firestoreDb.batch();
    let claimed = 0;
    docsById.forEach((doc) => {
      const row = doc.data() || {};
      if (!row.buyerUid || row.buyerUid === profile.uid) {
        batch.set(
          doc.ref,
          {
            buyerUid: profile.uid,
            buyerName: profile.displayName || '',
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        claimed += 1;
      }
    });
    if (claimed > 0) await batch.commit();
    return claimed;
  }

  async function listSavedFreelancers(uid) {
    const firestoreDb = getFirestore();
    const snap = await firestoreDb
      .collection('buyers')
      .doc(uid)
      .collection('saved_freelancers')
      .limit(100)
      .get();
    const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
    rows.sort((a, b) => dateValue(b.savedAt) - dateValue(a.savedAt));
    return rows;
  }

  async function listBuyerReceipts(uid) {
    const firestoreDb = getFirestore();
    const rows = [];
    const receiptAmount = (row) =>
      String(row.currency || 'BDT').toUpperCase() === 'BDT'
        ? (row.bdtAmount ?? row.amount)
        : row.amount;
    try {
      const requests = await firestoreDb
        .collection('payment_requests')
        .where('userId', '==', uid)
        .limit(100)
        .get();
      requests.docs.forEach((doc) => {
        const r = doc.data() || {};
        rows.push({
          id: `req_${doc.id}`,
          createdAt: dateIso(r.createdAt),
          label: `Minute pack: ${r.packName || r.packId || 'Minutes'}`,
          reference: doc.id,
          amount: r.amount,
          currency: r.currency || 'BDT',
          status: r.status || 'pending',
        });
      });
    } catch (_) {}

    try {
      const sent = await firestoreDb
        .collection('p2p_payments')
        .where('senderId', '==', uid)
        .limit(100)
        .get();
      sent.docs.forEach((doc) => {
        const r = doc.data() || {};
        rows.push({
          id: `p2p_s_${doc.id}`,
          createdAt: dateIso(r.createdAt),
          label: `Payment sent to ${r.recipientName || 'freelancer'}`,
          reference: doc.id,
          amount: receiptAmount(r),
          currency: r.currency || 'BDT',
          status: r.status || 'pending',
        });
      });
    } catch (_) {}

    try {
      const received = await firestoreDb
        .collection('p2p_payments')
        .where('recipientId', '==', uid)
        .limit(100)
        .get();
      received.docs.forEach((doc) => {
        const r = doc.data() || {};
        rows.push({
          id: `p2p_r_${doc.id}`,
          createdAt: dateIso(r.createdAt),
          label: `Payment received from ${r.senderName || 'client'}`,
          reference: doc.id,
          amount: receiptAmount(r),
          currency: r.currency || 'BDT',
          status: r.status || 'pending',
        });
      });
    } catch (_) {}

    rows.sort((a, b) => dateValue(b.createdAt) - dateValue(a.createdAt));
    return rows;
  }

  async function listSupportThreads(uid) {
    const firestoreDb = getFirestore();
    const snap = await firestoreDb
      .collection('support_threads')
      .where('buyerUid', '==', uid)
      .limit(100)
      .get();
    const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
    rows.sort(
      (a, b) =>
        dateValue(b.lastMessageAt || b.createdAt) -
        dateValue(a.lastMessageAt || a.createdAt)
    );
    return rows;
  }

  async function supportThreadMessages(threadId) {
    const firestoreDb = getFirestore();
    const snap = await firestoreDb
      .collection('support_threads')
      .doc(threadId)
      .collection('messages')
      .limit(200)
      .get();
    const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
    rows.sort((a, b) => dateValue(a.createdAt) - dateValue(b.createdAt));
    return rows;
  }

  return {
    hydrateBookings,
    listBuyerBookings,
    claimBuyerBookings,
    listSavedFreelancers,
    listBuyerReceipts,
    listSupportThreads,
    supportThreadMessages,
  };
}
