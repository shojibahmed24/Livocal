import crypto from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';

const LINK_COLLECTION = 'room_buyer_links';
const CALL_COLLECTION = 'buyer_calls';
const LINK_TTL_MS = 2 * 60 * 60 * 1000;

function tokenKey(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export async function linkBuyerToGuestToken({
  firestore,
  token,
  buyerUid,
  buyerName,
  roomId,
}) {
  if (!firestore || !token || !buyerUid) return;
  const now = Date.now();
  await firestore
    .collection(LINK_COLLECTION)
    .doc(tokenKey(token))
    .set({
      buyerUid,
      buyerName: buyerName || '',
      roomId: roomId || '',
      createdAt: Timestamp.fromMillis(now),
      expiresAt: Timestamp.fromMillis(now + LINK_TTL_MS),
    });
}

export async function takeBuyerForGuestToken({ firestore, token }) {
  if (!firestore || !token) return null;
  const ref = firestore.collection(LINK_COLLECTION).doc(tokenKey(token));
  try {
    const snap = await ref.get();
    if (!snap.exists) return null;
    const data = snap.data() || {};
    const expiresAt = data.expiresAt?.toMillis?.() || 0;
    if (!expiresAt || expiresAt < Date.now()) {
      await ref.delete().catch(() => {});
      return null;
    }
    // One call record per link; a reconnect reuses the active record via room
    // memory, so the link can be consumed now.
    await ref.delete().catch(() => {});
    return {
      buyerUid: data.buyerUid || '',
      buyerName: data.buyerName || '',
      roomId: data.roomId || '',
    };
  } catch (_) {
    return null;
  }
}

export async function startBuyerCall({
  firestore,
  buyerUid,
  buyerName,
  hostUid,
  hostName,
  roomId,
}) {
  if (!firestore || !buyerUid) return null;
  const ref = firestore.collection(CALL_COLLECTION).doc();
  const now = new Date().toISOString();
  await ref.set({
    id: ref.id,
    buyerUid,
    buyerName: buyerName || '',
    hostUid: hostUid || '',
    hostName: hostName || '',
    roomId: roomId || '',
    source: 'browser',
    status: 'active',
    startedAt: now,
    endedAt: '',
    durationSeconds: 0,
    createdAt: now,
  });
  return ref.id;
}

export async function cleanupExpiredBuyerLinks(firestore) {
  if (!firestore) return 0;
  try {
    const cutoff = Timestamp.fromMillis(Date.now());
    const snap = await firestore
      .collection(LINK_COLLECTION)
      .where('expiresAt', '<', cutoff)
      .limit(100)
      .get();
    if (snap.empty) return 0;
    const batch = firestore.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    return snap.size;
  } catch (_) {
    return 0;
  }
}

export async function endBuyerCall({ firestore, callId }) {
  if (!firestore || !callId) return;
  try {
    const ref = firestore.collection(CALL_COLLECTION).doc(callId);
    const snap = await ref.get();
    if (!snap.exists) return;
    const data = snap.data() || {};
    const startedAt = Date.parse(data.startedAt);
    const durationSeconds = Number.isFinite(startedAt)
      ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
      : 0;
    await ref.set(
      {
        status: 'ended',
        endedAt: new Date().toISOString(),
        durationSeconds,
      },
      { merge: true }
    );
  } catch (_) {}
}

export async function listBuyerCalls(firestore, uid) {
  if (!firestore || !uid) return [];
  const rows = [];
  try {
    const snap = await firestore
      .collection(CALL_COLLECTION)
      .where('buyerUid', '==', uid)
      .limit(100)
      .get();
    snap.docs.forEach((doc) => {
      const c = doc.data() || {};
      rows.push({
        id: doc.id,
        source: 'browser',
        label: c.hostName ? `Browser call · ${c.hostName}` : 'Browser call',
        startedAt: c.startedAt || '',
        durationSeconds: Number(c.durationSeconds || 0),
        status: c.status || 'active',
      });
    });
  } catch (_) {}

  // Include app calls where the buyer was caller or callee.
  for (const field of ['callerId', 'calleeId']) {
    try {
      const snap = await firestore
        .collection('call_summaries')
        .where(field, '==', uid)
        .limit(100)
        .get();
      snap.docs.forEach((doc) => {
        const c = doc.data() || {};
        rows.push({
          id: `${field}_${doc.id}`,
          source: 'app',
          label: 'In-app call',
          startedAt: c.endedAt || '',
          durationSeconds: Number(c.totalDurationSeconds || 0),
          status: 'ended',
        });
      });
    } catch (_) {}
  }

  const seen = new Set();
  const deduped = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    deduped.push(row);
  }
  deduped.sort(
    (a, b) => (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0)
  );
  return deduped;
}
