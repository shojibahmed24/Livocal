/** Confirmed-booking reminder email job. */

export function createBookingReminderJob({
  getFirestore,
  emailConfigured,
  isEmail,
  buyerContact,
  bookingReminderEmail,
  publicUrl,
  sendEmailOnce,
  now = () => Date.now(),
  logger = console,
} = {}) {
  async function runBookingReminderJob() {
    const firestoreDb = getFirestore();
    if (!firestoreDb || !emailConfigured()) return;
    const current = now();
    const horizon = current + 24 * 60 * 60 * 1000;
    try {
      const snap = await firestoreDb
        .collection('bookings')
        .where('status', '==', 'confirmed')
        .limit(500)
        .get();
      for (const doc of snap.docs) {
        const row = doc.data() || {};
        const start = Date.parse(row.startAt);
        if (!Number.isFinite(start) || start <= current || start > horizon) {
          continue;
        }
        let to = isEmail(row.guestContact) ? row.guestContact : '';
        let locale = row.locale || 'en';
        if (!to && row.buyerUid) {
          const contact = await buyerContact(firestoreDb, row.buyerUid);
          to = contact.email;
          locale = contact.locale || locale;
        }
        if (!to) continue;
        const template = bookingReminderEmail({
          hostName: row.hostName || 'Freelancer',
          startAt: row.startAt,
          link: publicUrl(`/buyer/bookings/${encodeURIComponent(doc.id)}`),
          locale,
        });
        await sendEmailOnce({
          firestore: firestoreDb,
          dedupeKey: `booking_reminder_${doc.id}_${new Date(start).toISOString().slice(0, 10)}`,
          to,
          subject: template.subject,
          html: template.html,
          text: template.text,
          tag: template.tag,
        }).catch(() => {});
      }
    } catch (err) {
      logger.warn('[Email] booking reminder job failed:', err.message);
    }
  }

  return { runBookingReminderJob };
}
