/** Recharge receipt email composition and deduplicated delivery. */

import { buyerContact, rechargeReceiptEmail, sendEmailOnce } from './index.js';

export function createRechargeReceiptMailer({
  getFirestore,
  buyerContactFn = buyerContact,
  rechargeReceiptEmailFn = rechargeReceiptEmail,
  sendEmailOnceFn = sendEmailOnce,
  logger = console,
} = {}) {
  async function emailRechargeReceipt({
    uid,
    minutes,
    amount,
    currency = 'BDT',
    method = 'Livocal',
    reference = '',
    trial = false,
    dedupeKey,
  }) {
    try {
      const firestoreDb = getFirestore();
      const contact = await buyerContactFn(firestoreDb, uid);
      if (!contact.email) return;
      const template = rechargeReceiptEmailFn({
        minutes,
        amount,
        currency,
        method,
        reference,
        trial,
        locale: contact.locale,
      });
      await sendEmailOnceFn({
        firestore: firestoreDb,
        dedupeKey,
        to: contact.email,
        subject: template.subject,
        html: template.html,
        text: template.text,
        tag: template.tag,
      });
    } catch (emailErr) {
      logger.warn('[Email] recharge receipt failed:', emailErr.message);
    }
  }

  return { emailRechargeReceipt };
}
