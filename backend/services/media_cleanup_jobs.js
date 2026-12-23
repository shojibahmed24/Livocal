/** Background cleanup jobs for expired disappearing messages and status stories. */

import { Timestamp } from 'firebase-admin/firestore';

export function createMediaCleanupJobs({
  getFirestore,
  isMediaOwnedByUid,
  deleteMediaUrl,
  sendPushToUser,
}) {
  /**
   * Authoritative background sweeper to purge expired disappearing messages across all chats.
   * Compares Firestore Timestamps accurately without cross-type serialization flaws.
   */
  async function purgeExpiredMessagesCore() {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return 0;
    const nowTimestamp = Timestamp.now();
    let deletedCount = 0;
    let lastChatDoc = null;
    let hasMore = true;

    while (hasMore) {
      let query = firestoreDb.collection('chats').limit(100);
      if (lastChatDoc) {
        query = query.startAfter(lastChatDoc);
      }
      const chatsSnap = await query.get();
      if (chatsSnap.empty) {
        hasMore = false;
        break;
      }
      lastChatDoc = chatsSnap.docs[chatsSnap.docs.length - 1];
      if (chatsSnap.docs.length < 100) {
        hasMore = false;
      }

      for (const chatDoc of chatsSnap.docs) {
        const msgsSnap = await chatDoc.ref
          .collection('messages')
          .where('expiresAt', '<=', nowTimestamp)
          .limit(100)
          .get();

        if (msgsSnap.empty) continue;

        const purgedIds = [];
        for (const mDoc of msgsSnap.docs) {
          try {
            const msgData = mDoc.data() || {};
            const senderUid = String(msgData.senderId || '');
            const url = String(msgData.attachment?.url || '');
            if (
              url &&
              senderUid &&
              (await isMediaOwnedByUid({
                firestore: firestoreDb,
                uid: senderUid,
                url,
              }))
            ) {
              await deleteMediaUrl(url);
            }
          } catch (mediaErr) {
            console.warn(
              `[DisappearingMessages] media cleanup ${mDoc.id}:`,
              mediaErr?.message || mediaErr
            );
          }
          await mDoc.ref.delete();
          purgedIds.push(mDoc.id);
          deletedCount++;
        }

        // Notify recipient device with high-priority silent FCM push to purge local Isar storage immediately!
        const recipientUid = chatDoc.id;
        if (purgedIds.length > 0) {
          try {
            await sendPushToUser(recipientUid, {
              data: {
                type: 'PURGE_EXPIRED',
                messageId: purgedIds[0],
                messageIds: JSON.stringify(purgedIds),
              },
              android: { priority: 'high' },
            });
          } catch (pushErr) {
            console.warn(
              `[PurgePush] FCM send failed for ${recipientUid}:`,
              pushErr.message
            );
          }
        }
      }
    }
    return deletedCount;
  }

  /**
   * Deletes status stories older than 24 hours together with their Cloudinary
   * image. Firestore expiry alone left the public asset online forever.
   */
  async function purgeExpiredStatusesCore() {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return 0;
    const cutoff = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
    let deleted = 0;
    try {
      const snap = await firestoreDb
        .collection('statuses')
        .where('timestamp', '<', cutoff)
        .limit(200)
        .get();
      for (const doc of snap.docs) {
        const statusData = doc.data() || {};
        const ownerUid = String(statusData.userId || '');
        const mediaUrl = statusData.mediaUrl;
        try {
          if (
            mediaUrl &&
            ownerUid &&
            (await isMediaOwnedByUid({
              firestore: firestoreDb,
              uid: ownerUid,
              url: mediaUrl,
            }))
          ) {
            await deleteMediaUrl(mediaUrl);
          }
          await doc.ref.delete();
          deleted++;
        } catch (err) {
          console.warn(
            `[StatusCleanup] Could not delete status ${doc.id}:`,
            err?.message || err
          );
        }
      }
    } catch (err) {
      console.warn('[StatusCleanup] query failed:', err.message);
    }
    return deleted;
  }

  return {
    purgeExpiredMessagesCore,
    purgeExpiredStatusesCore,
  };
}
