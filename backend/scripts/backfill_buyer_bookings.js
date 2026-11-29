/**
 * Backfill buyer identity on existing guest bookings.
 *
 *   node scripts/backfill_buyer_bookings.js          # dry run
 *   node scripts/backfill_buyer_bookings.js --apply  # write
 *
 * Requires FIREBASE_SERVICE_ACCOUNT in the environment or serviceAccountKey.json
 * in the backend folder. Never logs raw phone numbers or hashes in full.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { hashPhone, normalizeBuyerPhone } from '../services/buyer/identity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apply = process.argv.includes('--apply');

let serviceAccount = null;
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
} else {
  const local = path.join(__dirname, '..', 'serviceAccountKey.json');
  if (fs.existsSync(local)) {
    serviceAccount = JSON.parse(fs.readFileSync(local, 'utf8'));
  }
}
if (!serviceAccount) {
  console.error('Firebase credentials are required.');
  process.exit(1);
}

const app = initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore(app);

async function findBuyer(phoneHash) {
  const snap = await db
    .collection('buyers')
    .where('phoneHash', '==', phoneHash)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, ...(doc.data() || {}) };
}

let scanned = 0;
let matchedPhone = 0;
let claimed = 0;
let last = null;

while (true) {
  let query = db.collection('bookings').orderBy('createdAt').limit(200);
  if (last) query = query.startAfter(last);
  const snap = await query.get();
  if (snap.empty) break;
  last = snap.docs[snap.docs.length - 1];

  for (const doc of snap.docs) {
    scanned += 1;
    const booking = doc.data() || {};
    if (booking.buyerPhoneHash) continue;
    const phone = normalizeBuyerPhone(booking.guestContact);
    if (!phone) continue;
    matchedPhone += 1;
    const phoneHash = hashPhone(phone);
    const buyer = await findBuyer(phoneHash);
    const patch = { buyerPhoneHash: phoneHash };
    if (buyer) {
      patch.buyerUid = buyer.uid || buyer.id;
      patch.buyerName = buyer.displayName || booking.guestName || '';
      claimed += 1;
    }
    if (apply) {
      await doc.ref.set(
        { ...patch, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
  }
}

console.log(
  `${apply ? 'APPLIED' : 'DRY RUN'}: scanned=${scanned} phoneMatches=${matchedPhone} buyerMatches=${claimed}`
);
