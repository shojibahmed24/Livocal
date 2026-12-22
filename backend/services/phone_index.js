import crypto from 'crypto';

const COLLECTION = 'phone_index';

function secret() {
  return String(
    process.env.PHONE_INDEX_SECRET ||
      process.env.OTP_SECRET ||
      process.env.JOIN_SECRET ||
      process.env.ADMIN_SECRET ||
      ''
  ).trim();
}

/** Stable, non-reversible key for a phone number. */
export function phoneIndexKey(phone) {
  const pepper = secret();
  if (!pepper) return '';
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return crypto.createHmac('sha256', pepper).update(digits).digest('hex');
}

/** Client-computable hash for zero-plaintext contact matching. */
export function phoneSha256(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return crypto.createHash('sha256').update(digits).digest('hex');
}

export function phoneIndexEnabled() {
  return Boolean(secret());
}

/** Adds or refreshes the private phone -> uid lookup row. */
export async function upsertPhoneIndex({ firestore, phone, uid } = {}) {
  if (!firestore || !uid) return false;
  const key = phoneIndexKey(phone);
  if (!key) return false;
  try {
    await firestore.collection(COLLECTION).doc(key).set(
      {
        uid,
        sha256: phoneSha256(phone),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn('[PhoneIndex] upsert failed:', err.message);
    return false;
  }
}

export async function deletePhoneIndex({ firestore, phone } = {}) {
  if (!firestore) return false;
  const key = phoneIndexKey(phone);
  if (!key) return false;
  try {
    await firestore.collection(COLLECTION).doc(key).delete();
    return true;
  } catch (err) {
    console.warn('[PhoneIndex] delete failed:', err.message);
    return false;
  }
}

/**
 * Looks up many phone numbers in batches. Returns a Map of
 * `phoneKey -> uid`; raw phone numbers never leave the server.
 */
export async function lookupPhoneIndexes({ firestore, phones } = {}) {
  const result = new Map();
  if (!firestore) return result;
  const keys = [
    ...new Set((Array.isArray(phones) ? phones : []).map(phoneIndexKey)),
  ].filter(Boolean);
  for (let i = 0; i < keys.length; i += 300) {
    const chunk = keys.slice(i, i + 300);
    try {
      const refs = chunk.map((key) =>
        firestore.collection(COLLECTION).doc(key)
      );
      const docs = await firestore.getAll(...refs);
      docs.forEach((doc, index) => {
        if (!doc.exists) return;
        const uid = String(doc.data()?.uid || '');
        if (uid) result.set(chunk[index], uid);
      });
    } catch (err) {
      console.warn('[PhoneIndex] lookup failed:', err.message);
    }
  }
  return result;
}
