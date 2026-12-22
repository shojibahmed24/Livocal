import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const emulatorHostPort = (
  process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
).split(':');
const testEnv = await initializeTestEnvironment({
  projectId: 'demo-livocal',
  firestore: {
    host: emulatorHostPort[0] || '127.0.0.1',
    port: Number(emulatorHostPort[1] || 8080),
    rules: fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
  },
});

const alice = () => testEnv.authenticatedContext('alice').firestore();
const bob = () => testEnv.authenticatedContext('bob').firestore();
const carol = () => testEnv.authenticatedContext('carol').firestore();
const anon = () => testEnv.unauthenticatedContext().firestore();

async function seed() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'alice'), {
      id: 'alice',
      name: 'Alice',
      activityStatus: 'online',
    });
    await setDoc(doc(db, 'users', 'bob'), {
      id: 'bob',
      name: 'Bob',
      activityStatus: 'online',
    });
    await setDoc(doc(db, 'users', 'alice', 'wallet', 'current'), {
      balanceMinutes: 5,
      trialMinutes: 0,
    });
    await setDoc(doc(db, 'statuses', 'old'), {
      userId: 'alice',
      text: 'old status',
      allowedUserIds: ['bob'],
      timestamp: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    await setDoc(doc(db, 'statuses', 'fresh'), {
      userId: 'alice',
      text: 'fresh status',
      allowedUserIds: ['bob'],
      timestamp: new Date(),
    });
    await setDoc(doc(db, 'chats', 'bob', 'messages', 'm2'), {
      id: 'm2',
      senderId: 'alice',
      receiverId: 'bob',
      content: 'hello',
      status: 'SENT',
      timestamp: new Date(),
      deletedForEveryone: false,
    });
    await setDoc(doc(db, 'chats', 'bob', 'messages', 'm3'), {
      id: 'm3',
      senderId: 'alice',
      receiverId: 'bob',
      content: 'keep me',
      status: 'SENT',
      timestamp: new Date(),
      deletedForEveryone: false,
    });
  });
}

await testEnv.clearFirestore();
await seed();

// 1. Profile isolation: own doc readable, admin/financial fields immutable.
await assertSucceeds(getDoc(doc(alice(), 'users', 'alice')));
await assertFails(getDoc(doc(anon(), 'users', 'alice')));
await assertFails(updateDoc(doc(alice(), 'users', 'alice'), { isAdmin: true }));
await assertFails(updateDoc(doc(alice(), 'users', 'alice'), { phone: '+8801700000000' }));

// 2. Wallet is read-only to the owner; writes must go through the relay.
await assertSucceeds(getDoc(doc(alice(), 'users', 'alice', 'wallet', 'current')));
await assertFails(
  setDoc(doc(alice(), 'users', 'alice', 'wallet', 'current'), {
    balanceMinutes: 999,
  })
);

// 3. Chat: sender writes to the recipient inbox; recipient reads; third party cannot.
await assertSucceeds(
  setDoc(doc(alice(), 'chats', 'bob', 'messages', 'm1'), {
    id: 'm1',
    senderId: 'alice',
    receiverId: 'bob',
    content: 'hi Bob',
    status: 'SENT',
    timestamp: new Date(),
  })
);
await assertSucceeds(getDoc(doc(bob(), 'chats', 'bob', 'messages', 'm2')));
await assertFails(getDoc(doc(carol(), 'chats', 'bob', 'messages', 'm2')));
await assertFails(
  addDoc(collection(carol(), 'chats', 'bob', 'messages'), {
    id: 'spoof',
    senderId: 'alice',
    receiverId: 'bob',
    content: 'spoofed',
  })
);

// 4. Call documents: only the two parties can read/update.
await assertSucceeds(
  setDoc(doc(alice(), 'calls', 'c1'), {
    callId: 'c1',
    callerId: 'alice',
    calleeId: 'bob',
    status: 'ringing',
    createdAt: Date.now(),
  })
);
await assertSucceeds(getDoc(doc(bob(), 'calls', 'c1')));
await assertFails(getDoc(doc(carol(), 'calls', 'c1')));
await assertSucceeds(
  updateDoc(doc(alice(), 'calls', 'c1'), { status: 'connected' })
);
// Clients cannot create calls with server-billing fields or arbitrary keys.
await assertFails(
  setDoc(doc(alice(), 'calls', 'c_extra_cost'), {
    callId: 'c_extra_cost',
    callerId: 'alice',
    calleeId: 'bob',
    status: 'ringing',
    createdAt: Date.now(),
    providerCostUsd: 0,
  })
);
await assertFails(
  setDoc(doc(alice(), 'calls', 'c_extra_provider'), {
    callId: 'c_extra_provider',
    callerId: 'alice',
    calleeId: 'bob',
    status: 'ringing',
    createdAt: Date.now(),
    translationProvider: 'gemini',
  })
);
await assertFails(
  setDoc(doc(alice(), 'calls', 'c_extra_field'), {
    callId: 'c_extra_field',
    callerId: 'alice',
    calleeId: 'bob',
    status: 'ringing',
    createdAt: Date.now(),
    arbitraryField: true,
  })
);

// 5. Reports: a user may create one but never read the queue.
await assertSucceeds(
  addDoc(collection(alice(), 'reports'), {
    reporterId: 'alice',
    reportedUserId: 'bob',
    reason: 'Harassment',
  })
);
await assertFails(
  getDoc(doc(alice(), 'reports', 'anything'))
);

// 6. Statuses expire at 24 hours.
await assertSucceeds(getDoc(doc(bob(), 'statuses', 'fresh')));
await assertFails(getDoc(doc(bob(), 'statuses', 'old')));

// 7. Delete-for-everyone is a one-way canonical tombstone.
await assertSucceeds(
  updateDoc(doc(alice(), 'chats', 'bob', 'messages', 'm2'), {
    content: '🚫 This message was deleted',
    attachment: null,
    deletedForEveryone: true,
  })
);
await assertFails(
  updateDoc(doc(alice(), 'chats', 'bob', 'messages', 'm2'), {
    content: 'rewritten',
    deletedForEveryone: true,
  })
);
await assertFails(
  updateDoc(doc(alice(), 'chats', 'bob', 'messages', 'm3'), {
    deletedForEveryone: true,
  })
);
await assertFails(
  updateDoc(doc(alice(), 'chats', 'bob', 'messages', 'm2'), {
    deletedForEveryone: false,
  })
);

// 8. Reset tokens are server-only.
await assertFails(getDoc(doc(anon(), 'password_resets', 'token')));

// 9. Shared per-call provider pins are Admin SDK only (relay writes them).
await testEnv.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'call_provider_pins', 'p1'), {
    providerId: 'gemini',
    createdAtMs: 1,
    expiresAtMs: 2,
  });
});
await assertFails(getDoc(doc(alice(), 'call_provider_pins', 'p1')));
await assertFails(
  setDoc(doc(alice(), 'call_provider_pins', 'p2'), {
    providerId: 'gemini',
    createdAtMs: 1,
    expiresAtMs: 2,
  })
);
await assertFails(
  updateDoc(doc(alice(), 'call_provider_pins', 'p1'), {
    providerId: 'palabra',
  })
);
await assertFails(deleteDoc(doc(alice(), 'call_provider_pins', 'p1')));
await assertFails(getDoc(doc(anon(), 'call_provider_pins', 'p1')));
await assertFails(
  setDoc(doc(anon(), 'call_provider_pins', 'p3'), {
    providerId: 'gemini',
    createdAtMs: 1,
    expiresAtMs: 2,
  })
);
await assertFails(
  updateDoc(doc(anon(), 'call_provider_pins', 'p1'), {
    expiresAtMs: 3,
  })
);
await assertFails(deleteDoc(doc(anon(), 'call_provider_pins', 'p1')));

await testEnv.cleanup();
console.log('Firestore rules emulator checks: PASS');
