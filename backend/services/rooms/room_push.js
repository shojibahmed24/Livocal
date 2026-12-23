/** High-priority push waking the host when a browser guest joins a room. */

export function createRoomIncomingCallPush({
  getFirestore,
  getMessaging,
  signJoinToken,
  canonicalOrigin,
  sendPushToUser,
  now = () => Date.now(),
  logger = console,
} = {}) {
  /**
   * Wakes the freelancer's phone when a browser buyer joins their guest room.
   * This is a data-only, high-priority push so the background isolate can show
   * CallKit even when the app is backgrounded or killed.
   */
  async function sendRoomIncomingCallPush(room) {
    if (!getFirestore() || !getMessaging() || !room?.hostUid) return;
    try {
      const hostToken = signJoinToken(room.roomId, 'host');
      const guestToken = signJoinToken(room.roomId, 'guest');
      const slug = encodeURIComponent(room.slug || '');
      const roomUrl = slug
        ? `${canonicalOrigin}/room/${slug}?t=${encodeURIComponent(hostToken)}`
        : '';
      const guestUrl = `${canonicalOrigin}/join/${guestToken}`;
      await sendPushToUser(room.hostUid, {
        data: {
          type: 'ROOM_INCOMING_CALL',
          callId: `room_${room.roomId}`,
          roomId: String(room.roomId),
          roomUrl,
          guestUrl,
          hostName: String(room.hostName || 'Livocal'),
          guestName: String(room.buyerName || 'Browser guest'),
          timestamp: String(now()),
        },
        android: {
          priority: 'high',
          ttl: 45000,
        },
      });
      logger.log(
        `[GuestRoom] rang host ${room.hostUid} for room ${room.roomId}`
      );
    } catch (err) {
      logger.warn('[GuestRoom] host ring failed:', err.message);
    }
  }

  return { sendRoomIncomingCallPush };
}
