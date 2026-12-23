/** Browser guest-room tokens, in-memory cache and Firestore room registry. */

import crypto from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

export const JOIN_ROOM_TTL_MS = 2 * 60 * 60 * 1000;

export function createJoinRoomService({
  getFirestore,
  secret,
  cryptoImpl = crypto,
  now = () => Date.now(),
  logger = console,
  fieldValue = FieldValue,
  TimestampImpl = Timestamp,
} = {}) {
  const joinRooms = new Map();

  function signJoinToken(roomId, role, ttlSeconds = 7200) {
    const exp = Math.floor(now() / 1000) + ttlSeconds;
    const payload = `${roomId}.${role}.${exp}`;
    const sig = cryptoImpl
      .createHmac('sha256', secret)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyJoinToken(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 4) return null;
    const [roomId, role, expRaw, sig] = parts;
    const expected = cryptoImpl
      .createHmac('sha256', secret)
      .update(`${roomId}.${role}.${expRaw}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !cryptoImpl.timingSafeEqual(a, b)) return null;
    if (Number(expRaw) * 1000 < now()) return null;
    if (role !== 'host' && role !== 'guest') return null;
    return { roomId, role };
  }

  function memoryRoom(roomId, hostName, expires, slug, hostUid) {
    let room = joinRooms.get(roomId);
    if (!room) {
      room = {
        host: null,
        guest: null,
        hostName: hostName || 'Livocal',
        expires: expires || now() + JOIN_ROOM_TTL_MS,
        slug: slug || '',
        hostUid: hostUid || '',
      };
      joinRooms.set(roomId, room);
    } else {
      if (slug) room.slug = slug;
      if (hostUid) room.hostUid = hostUid;
    }
    return room;
  }

  /**
   * Reuses the host's live room when it is still open so a browser reload or a
   * relay restart does not invalidate the guest link that was already shared.
   */
  async function getOrCreateJoinRoom(slug, hostName, hostUid) {
    const firestoreDb = getFirestore();
    const name = hostName || 'Livocal';
    const current = now();
    if (firestoreDb) {
      try {
        const snapshot = await firestoreDb
          .collection('join_rooms')
          .where('slug', '==', slug)
          .limit(5)
          .get();
        let best = null;
        snapshot.forEach((doc) => {
          const data = doc.data() || {};
          const exp = data.expiresAt?.toMillis
            ? data.expiresAt.toMillis()
            : Number(data.expiresAt) || 0;
          if (exp > current && (!best || exp > best.expires)) {
            best = {
              roomId: doc.id,
              exp,
              hostName: data.hostName || name,
              hostUid: data.hostUid || hostUid || '',
            };
          }
        });
        if (best) {
          if (!best.hostUid && hostUid) {
            best.hostUid = hostUid;
            firestoreDb
              .collection('join_rooms')
              .doc(best.roomId)
              .set({ hostUid }, { merge: true })
              .catch(() => {});
          }
          memoryRoom(best.roomId, best.hostName, best.exp, slug, best.hostUid);
          return {
            roomId: best.roomId,
            hostName: best.hostName,
            hostUid: best.hostUid,
            expires: best.exp,
          };
        }
        const roomId = cryptoImpl.randomBytes(9).toString('hex');
        const expires = current + JOIN_ROOM_TTL_MS;
        await firestoreDb
          .collection('join_rooms')
          .doc(roomId)
          .set({
            slug,
            roomId,
            hostName: name,
            hostUid: hostUid || '',
            createdAt: fieldValue.serverTimestamp(),
            expiresAt: TimestampImpl.fromMillis(expires),
          });
        memoryRoom(roomId, name, expires, slug, hostUid);
        return { roomId, hostName: name, hostUid: hostUid || '', expires };
      } catch (err) {
        logger.warn('[GuestRoom] registry unavailable:', err.message);
      }
    }
    const roomId = cryptoImpl.randomBytes(9).toString('hex');
    const expires = current + JOIN_ROOM_TTL_MS;
    memoryRoom(roomId, name, expires, slug, hostUid);
    return { roomId, hostName: name, hostUid: hostUid || '', expires };
  }

  async function loadJoinRoom(roomId) {
    const cached = joinRooms.get(roomId);
    if (cached) return cached;
    const firestoreDb = getFirestore();
    if (!firestoreDb) return null;
    try {
      const doc = await firestoreDb.collection('join_rooms').doc(roomId).get();
      if (!doc.exists) return null;
      const data = doc.data() || {};
      const exp = data.expiresAt?.toMillis
        ? data.expiresAt.toMillis()
        : Number(data.expiresAt) || 0;
      if (exp < now()) return null;
      return memoryRoom(roomId, data.hostName, exp, data.slug, data.hostUid);
    } catch (err) {
      logger.warn('[GuestRoom] room load failed:', err.message);
      return null;
    }
  }

  function sweepExpiredJoinRooms() {
    const current = now();
    for (const [roomId, room] of joinRooms.entries()) {
      if (room.expires < current && !room.host && !room.guest) {
        joinRooms.delete(roomId);
      }
    }
  }

  return {
    joinRooms,
    signJoinToken,
    verifyJoinToken,
    memoryRoom,
    getOrCreateJoinRoom,
    loadJoinRoom,
    sweepExpiredJoinRooms,
  };
}
