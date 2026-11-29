import crypto from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';

const RECOVERY_DOC = 'admin_security/recovery';
const RECOVERY_COUNT = 10;
const PEPPER =
  process.env.ADMIN_RECOVERY_PEPPER?.trim() ||
  process.env.ADMIN_SESSION_SECRET?.trim() ||
  process.env.ADMIN_SECRET?.trim() ||
  'livocal-admin-recovery';

function hash(code) {
  return crypto
    .createHmac('sha256', PEPPER)
    .update(String(code).replace(/[\s-]/g, '').toUpperCase())
    .digest('hex');
}

function generateCode() {
  const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

export function generateRecoveryCodes(count = RECOVERY_COUNT) {
  const codes = [];
  for (let i = 0; i < count; i += 1) codes.push(generateCode());
  return codes;
}

export async function storeRecoveryCodes(firestore, codes) {
  const doc = firestore.collection('admin_security').doc('recovery');
  await doc.set({
    hashes: codes.map(hash),
    createdAt: Timestamp.now(),
    used: 0,
  });
}

export async function recoveryStatus(firestore) {
  if (!firestore) return { exists: false, remaining: 0 };
  try {
    const snap = await firestore.collection('admin_security').doc('recovery').get();
    if (!snap.exists) return { exists: false, remaining: 0 };
    const data = snap.data() || {};
    return {
      exists: true,
      remaining: Array.isArray(data.hashes) ? data.hashes.length : 0,
      createdAt: data.createdAt?.toDate?.()?.toISOString?.() || null,
    };
  } catch (_) {
    return { exists: false, remaining: 0 };
  }
}

export async function consumeRecoveryCode(firestore, code) {
  if (!firestore) return false;
  const cleaned = String(code || '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-F0-9]{10}$/.test(cleaned)) return false;
  const target = hash(cleaned);
  const ref = firestore.collection('admin_security').doc('recovery');

  try {
    return await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const data = snap.data() || {};
      const hashes = Array.isArray(data.hashes) ? data.hashes : [];
      let matchIndex = -1;
      for (let i = 0; i < hashes.length; i += 1) {
        const a = Buffer.from(String(hashes[i] || ''));
        const b = Buffer.from(target);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          matchIndex = i;
          break;
        }
      }
      if (matchIndex < 0) return false;
      hashes.splice(matchIndex, 1);
      tx.update(ref, {
        hashes,
        used: Number(data.used || 0) + 1,
        lastUsedAt: Timestamp.now(),
      });
      return true;
    });
  } catch (err) {
    console.warn('[AdminRecovery] consume failed:', err.message);
    return false;
  }
}
