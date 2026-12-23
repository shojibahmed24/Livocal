/** FCM device-token lookup and multicast push delivery. */

import { FieldValue } from 'firebase-admin/firestore';

export function createPushService({
  getFirestore,
  getMessaging,
  fieldValue = FieldValue,
} = {}) {
  /**
   * Returns every active FCM token for a user. New builds store an array so a
   * user can be signed in on more than one device; older builds only stored
   * `token`, which is still honoured.
   */
  async function getFcmTokensForUser(uid) {
    const firestoreDb = getFirestore();
    if (!firestoreDb || !uid) return [];
    try {
      const snap = await firestoreDb.collection('fcmTokens').doc(uid).get();
      if (!snap.exists) return [];
      const data = snap.data() || {};
      const tokens = new Set();
      if (Array.isArray(data.tokens)) {
        data.tokens.forEach((t) => {
          const token = String(t || '').trim();
          if (token) tokens.add(token);
        });
      }
      const legacy = String(data.token || '').trim();
      if (legacy) tokens.add(legacy);
      return [...tokens];
    } catch (err) {
      console.warn('[Push] token lookup failed:', err.message);
      return [];
    }
  }

  /**
   * Sends one payload to every device of a user. Returns null when the user has
   * no token. FCM prunes invalid tokens from `tokens` automatically.
   */
  async function sendPushToUser(uid, payload) {
    const messagingService = getMessaging();
    if (!messagingService) return null;
    const tokens = await getFcmTokensForUser(uid);
    if (tokens.length === 0) return null;
    const { token: _ignored, ...rest } = payload || {};
    const response = await messagingService.sendEachForMulticast({
      tokens,
      ...rest,
    });
    // Prune tokens FCM reports as unregistered so the array cannot grow forever.
    try {
      const firestoreDb = getFirestore();
      const dead = tokens.filter((_, i) => {
        const code = response.responses?.[i]?.error?.code || '';
        return (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        );
      });
      if (dead.length > 0) {
        await firestoreDb.collection('fcmTokens').doc(uid).update({
          tokens: fieldValue.arrayRemove(...dead),
        });
      }
    } catch (pruneErr) {
      console.warn('[Push] token prune failed:', pruneErr.message);
    }
    return response;
  }

  return { getFcmTokensForUser, sendPushToUser };
}
