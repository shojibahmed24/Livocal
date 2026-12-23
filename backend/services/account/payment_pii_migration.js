/** One-time boot migration moving legacy user payment fields to wallet settings. */

import { FieldValue } from 'firebase-admin/firestore';

export function createPaymentPiiMigration({
  getFirestore,
  fieldValue = FieldValue,
  logger = console,
  now = () => new Date(),
} = {}) {
  async function autoRunPaymentPiiMigrationOnBoot() {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return;

    const PAYMENT_FIELDS = [
      'binancePayId',
      'cryptoUsdtTrc20',
      'cryptoUsdtBep20',
      'bkashNumber',
      'nagadNumber',
    ];

    try {
      const migrationRef = firestoreDb
        .collection('_system_migrations')
        .doc('payment_pii_isolation');
      const doc = await migrationRef.get();
      if (doc.exists && doc.data() && doc.data().completed) {
        logger.log(
          `[Migration] User Payment PII isolation already completed on ${doc.data().completedAt}`
        );
        return;
      }

      logger.log(
        '[Migration] Checking and running one-time User Payment PII Isolation Migration on boot...'
      );
      const usersSnapshot = await firestoreDb.collection('users').get();
      let scannedUsers = 0;
      let migratedUsers = 0;
      let scrubbedUsers = 0;

      for (const userDoc of usersSnapshot.docs) {
        scannedUsers++;
        const userData = userDoc.data();
        const paymentUpdates = {};
        const deleteUpdates = {};
        let hasLegacyPayment = false;

        for (const field of PAYMENT_FIELDS) {
          if (field in userData) {
            hasLegacyPayment = true;
            const val = userData[field];
            if (typeof val === 'string' && val.trim().length > 0) {
              paymentUpdates[field] = val.trim();
            }
            deleteUpdates[field] = fieldValue.delete();
          }
        }

        if (hasLegacyPayment) {
          const batch = firestoreDb.batch();
          if (Object.keys(paymentUpdates).length > 0) {
            const settingsRef = userDoc.ref
              .collection('wallet')
              .doc('payment_settings');
            paymentUpdates.updatedAt = now().toISOString();
            paymentUpdates.migratedFromUserDoc = true;
            batch.set(settingsRef, paymentUpdates, { merge: true });
            migratedUsers++;
          }
          batch.update(userDoc.ref, deleteUpdates);
          await batch.commit();
          scrubbedUsers++;
        }
      }

      await migrationRef.set(
        {
          completed: true,
          completedAt: now().toISOString(),
          scannedUsers,
          migratedUsers,
          scrubbedUsers,
          triggeredBy: 'server_boot',
        },
        { merge: true }
      );

      logger.log(
        `[Migration] Boot migration complete. Scanned: ${scannedUsers}, Migrated: ${migratedUsers}, Scrubbed: ${scrubbedUsers}`
      );
    } catch (err) {
      logger.warn(
        '[Migration] Note: Payment PII migration boot check skipped or error:',
        err.message
      );
    }
  }

  return { autoRunPaymentPiiMigrationOnBoot };
}
