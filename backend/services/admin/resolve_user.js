/** Resolves the "phone or UID" field used by admin top-up tools. */

// Phone numbers live in Firebase Auth now (the shared users doc deliberately
// omits them). Direct UIDs and legacy phone fields are still accepted.
export async function resolveAdminUserUid({ firestore, auth, userId, phone }) {
  const raw = String(userId || phone || '').trim();
  if (!raw || !firestore) return '';

  // Direct UID, or a phone that happens to equal a document id.
  const direct = await firestore.collection('users').doc(raw).get();
  if (direct.exists) return raw;

  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return '';

  const e164Candidates = new Set();
  if (raw.startsWith('+')) e164Candidates.add(`+${digits}`);
  if (digits.startsWith('880')) e164Candidates.add(`+${digits}`);
  else if (digits.startsWith('0')) e164Candidates.add(`+880${digits.slice(1)}`);
  else {
    e164Candidates.add(`+880${digits}`);
    e164Candidates.add(`+${digits}`);
  }

  if (auth) {
    for (const e164 of e164Candidates) {
      try {
        const record = await auth.getUserByPhoneNumber(e164);
        if (record?.uid) return record.uid;
      } catch (_) {
        // auth/user-not-found is expected for unknown numbers
      }
    }
  }

  // Legacy rows may still carry a phone field.
  const values = new Set([raw, digits, ...e164Candidates]);
  for (const value of values) {
    for (const field of ['phone.number', 'phone.formattedNumber']) {
      const query = await firestore
        .collection('users')
        .where(field, '==', value)
        .limit(1)
        .get();
      if (!query.empty) return query.docs[0].id;
    }
  }
  return '';
}
