import assert from 'node:assert/strict';
import fs from 'node:fs';
import { purgeAccountRecords } from '../services/account_cleanup.js';

const DELETE = { __delete: true };

function makeFakeFirestore() {
  const docs = new Map();
  function makeRef(col, id) {
    const key = `${col}/${id}`;
    return {
      id,
      path: key,
      async get() {
        const data = docs.get(key);
        return { exists: data !== undefined, data: () => data };
      },
      async delete() {
        docs.delete(key);
      },
      async update(patch) {
        const current = { ...(docs.get(key) || {}) };
        for (const [k, v] of Object.entries(patch)) {
          if (v === DELETE) delete current[k];
          else current[k] = v;
        }
        docs.set(key, current);
      },
    };
  }
  const firestore = {
    docs,
    collection(name) {
      return {
        doc(id) {
          return makeRef(name, id);
        },
        where(field, op, value) {
          assert.equal(op, '==');
          return {
            async get() {
              const found = [];
              for (const [key, data] of docs.entries()) {
                const [col, id] = key.split('/');
                if (col !== name) continue;
                if (data?.[field] === value) {
                  found.push({ ref: makeRef(name, id), data: () => data });
                }
              }
              return { docs: found };
            },
          };
        },
      };
    },
    async recursiveDelete(ref) {
      const prefix = `${ref.path}/`;
      docs.delete(ref.path);
      for (const key of [...docs.keys()]) {
        if (key.startsWith(prefix)) docs.delete(key);
      }
    },
  };
  return firestore;
}

const db = makeFakeFirestore();
const seed = (key, data) => db.docs.set(key, data);
seed('buyers/u1', { uid: 'u1', email: 'a@b.c' });
seed('buyers/u1/saved_freelancers/f1', { uid: 'u1' });
seed('buyer_calls/c1', { buyerUid: 'u1' });
seed('buyer_calls/c2', { hostUid: 'u1' });
seed('buyer_notifications/n1', { buyerUid: 'u1' });
seed('room_buyer_links/l1', { buyerUid: 'u1' });
seed('phone_index/p1', { uid: 'u1' });
seed('call_summaries/s1', { callerId: 'u1', calleeId: 'u2' });
seed('call_summaries/s2', { callerId: 'u2', calleeId: 'u1' });
seed('presence/u1', { online: true });
seed('device_fingerprints/d1', { firstUid: 'u1', firstPhone: '+8801' });
seed('auth_passwords/u1', { passwordHash: 'x' });
seed('password_resets/r1', { uid: 'u1' });
seed('recharge_transactions/t1', {
  userId: 'u1',
  userPhone: '+8801',
  amountPaid: 100,
});
seed('payment_requests/pr1', {
  userId: 'u1',
  status: 'pending',
  senderPhone: '+8801',
});
seed('p2p_transfers/pt1', {
  fromUserId: 'u1',
  toUserId: 'u9',
  note: 'call me',
  minutes: 5,
});
seed('p2p_payments/pp1', {
  senderId: 'u1',
  recipientId: 'u9',
  senderName: 'Me',
  senderPhone: '+8801',
  amount: 20,
});
// Unrelated records must remain intact.
seed('buyers/u2', { uid: 'u2' });
seed('buyer_calls/c9', { buyerUid: 'u2' });
seed('recharge_transactions/t9', { userId: 'u2', userPhone: '+8802' });
seed('p2p_payments/pp9', { senderId: 'u2', recipientId: 'u1', senderName: 'Other' });

const { counts, errors } = await purgeAccountRecords({
  firestore: db,
  uid: 'u1',
  fieldDelete: DELETE,
});
assert.deepEqual(errors, []);
assert.equal(counts.buyers, 1);
assert.equal(counts.buyerCalls, 2);
assert.equal(counts.buyerNotifications, 1);
assert.equal(counts.roomBuyerLinks, 1);
assert.equal(counts.phoneIndex, 1);
assert.equal(counts.callSummaries, 2);
assert.equal(counts.presence, 1);
assert.equal(counts.deviceFingerprints, 1);
assert.equal(counts.authPasswords, 1);
assert.equal(counts.passwordResets, 1);

for (const gone of [
  'buyers/u1',
  'buyers/u1/saved_freelancers/f1',
  'buyer_calls/c1',
  'buyer_calls/c2',
  'buyer_notifications/n1',
  'room_buyer_links/l1',
  'phone_index/p1',
  'call_summaries/s1',
  'call_summaries/s2',
  'presence/u1',
  'device_fingerprints/d1',
  'auth_passwords/u1',
  'password_resets/r1',
]) {
  assert.equal(db.docs.has(gone), false, `${gone} deleted`);
}
const recharge = db.docs.get('recharge_transactions/t1');
assert.equal(recharge.userId, 'deleted_user');
assert.equal('userPhone' in recharge, false);
assert.equal(recharge.amountPaid, 100);
const pr = db.docs.get('payment_requests/pr1');
assert.equal(pr.status, 'cancelled');
assert.equal('senderPhone' in pr, false);
const transfer = db.docs.get('p2p_transfers/pt1');
assert.equal(transfer.fromUserId, 'deleted_user');
assert.equal(transfer.toUserId, 'u9');
assert.equal('note' in transfer, false);
const p2p = db.docs.get('p2p_payments/pp1');
assert.equal(p2p.senderId, 'deleted_user');
assert.equal(p2p.recipientId, 'u9');
assert.equal('senderPhone' in p2p, false);
assert.equal('senderName' in p2p, false);
assert.equal(p2p.amount, 20);
// Other user's payment record still exists, but the deleted participant ID is redacted.
assert.equal(db.docs.get('p2p_payments/pp9').senderId, 'u2');
assert.equal(db.docs.get('p2p_payments/pp9').recipientId, 'deleted_user');
assert.ok(db.docs.has('buyers/u2'));
assert.ok(db.docs.has('recharge_transactions/t9'));

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.ok(serverSource.includes('purgeAccountRecords'), 'account delete uses extra cleanup');
assert.ok(
  serverSource.includes("deleteStoragePrefix('attachments/', (name)") &&
    serverSource.includes("deleteStoragePrefix('statuses/', (name)"),
  'legacy root attachment/status storage is swept safely'
);

console.log('account cleanup checks passed');
