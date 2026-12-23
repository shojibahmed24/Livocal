import assert from 'node:assert/strict';
import { createBuyerActivityService } from '../services/buyer/activity.js';

function makeDb(state) {
  const calls = {
    profileReads: [],
    batchSets: [],
    batchCommits: 0,
    limits: [],
  };

  function docsFrom(values) {
    return {
      docs: values.map(([id, data]) => ({
        id,
        data: () => ({ ...data }),
        ref: { path: `${id}` },
      })),
    };
  }

  function collectionQuery(name) {
    return {
      doc(id) {
        if (name === 'profiles') {
          return {
            async get() {
              calls.profileReads.push(id);
              if (state.failProfile === id) throw new Error('profile read failed');
              const data = state.profiles[id];
              return {
                exists: data !== undefined,
                data: () => ({ ...(data || {}) }),
              };
            },
          };
        }
        if (name === 'support_threads') {
          return {
            collection(sub) {
              assert.equal(sub, 'messages');
              return {
                limit(count) {
                  calls.limits.push(count);
                  return {
                    async get() {
                      return docsFrom(state.messages[threadIdFix(id)] || []);
                    },
                  };
                },
              };
            },
          };
        }
        if (name === 'buyers') {
          return {
            collection(sub) {
              assert.equal(sub, 'saved_freelancers');
              return {
                limit(count) {
                  calls.limits.push(count);
                  return {
                    async get() {
                      return docsFrom(state.saved[id] || []);
                    },
                  };
                },
              };
            },
          };
        }
        throw new Error(`unexpected doc collection: ${name}/${id}`);
      },
      where(field, op, value) {
        assert.equal(op, '==');
        return {
          limit(count) {
            calls.limits.push(count);
            return {
              async get() {
                if (state.failCollection === name) throw new Error('query failed');
                const rows = (state[name] || []).filter(
                  ([, data]) => data[field] === value
                );
                return docsFrom(rows);
              },
            };
          },
        };
      },
    };
  }

  // Thread IDs are known up front; avoid a closure shadowing the query param.
  function threadIdFix(value) {
    return value;
  }

  const firestore = {
    collection: collectionQuery,
    batch() {
      return {
        set(ref, data, options) {
          calls.batchSets.push({ ref, data: { ...data }, options });
        },
        async commit() {
          calls.batchCommits += 1;
        },
      };
    },
  };
  return { firestore, calls };
}

const state = {
  profiles: {
    h1: { displayName: 'Host One', slug: 'host-one' },
    h2: { username: 'host-two' },
    h3: {},
  },
  bookings: [
    [
      'b1',
      {
        buyerUid: 'u1',
        hostUid: 'h1',
        startAt: '2026-01-02T00:00:00.000Z',
      },
    ],
    [
      'b2',
      {
        buyerUid: 'u1',
        hostUid: 'h1',
        hostName: 'Custom',
        startAt: '2026-01-03T00:00:00.000Z',
      },
    ],
    [
      'b3',
      {
        buyerUid: 'u1',
        hostUid: 'h2',
        startAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    [
      'b4',
      {
        buyerUid: 'u1',
        hostUid: 'h3',
        startAt: '2025-12-31T00:00:00.000Z',
      },
    ],
    ['g1', { buyerPhoneHash: 'phone-hash', hostUid: 'h1' }],
    [
      'g2',
      {
        buyerPhoneHash: 'phone-hash',
        buyerUid: 'u1',
        hostUid: 'h1',
      },
    ],
    [
      'g3',
      {
        buyerPhoneHash: 'phone-hash',
        buyerUid: 'other',
        hostUid: 'h1',
      },
    ],
  ],
  saved: {
    u1: [
      ['s1', { savedAt: '2026-01-01T00:00:00.000Z', name: 'Old' }],
      ['s2', { savedAt: '2026-01-03T00:00:00.000Z', name: 'New' }],
    ],
  },
  payment_requests: [
    [
      'pr1',
      {
        userId: 'u1',
        createdAt: '2026-01-01T00:00:00.000Z',
        packName: 'Starter',
        amount: 500,
        currency: 'BDT',
        status: 'paid',
      },
    ],
  ],
  p2p_payments: [
    [
      'p1',
      {
        senderId: 'u1',
        createdAt: '2026-01-03T00:00:00.000Z',
        recipientName: '',
        bdtAmount: 300,
        amount: 5,
        currency: 'BDT',
      },
    ],
    [
      'p2',
      {
        recipientId: 'u1',
        createdAt: '2026-01-02T00:00:00.000Z',
        senderName: '',
        amount: 7,
        currency: 'USD',
      },
    ],
  ],
  support_threads: [
    [
      't1',
      {
        buyerUid: 'u1',
        createdAt: '2026-01-01T00:00:00.000Z',
        subject: 'Old',
      },
    ],
    [
      't2',
      {
        buyerUid: 'u1',
        createdAt: '2026-01-02T00:00:00.000Z',
        lastMessageAt: '2026-01-03T00:00:00.000Z',
        subject: 'New',
      },
    ],
  ],
  messages: {
    t1: [
      ['m2', { createdAt: '2026-01-02T00:00:00.000Z', text: 'second' }],
      ['m1', { createdAt: '2026-01-01T00:00:00.000Z', text: 'first' }],
    ],
  },
};

{
  const { firestore, calls } = makeDb(state);
  const service = createBuyerActivityService({ getFirestore: () => firestore });

  const bookings = await service.listBuyerBookings('u1');
  assert.deepEqual(
    bookings.map((row) => row.id),
    ['b2', 'b1', 'b3', 'b4', 'g2']
  );
  assert.equal(bookings[0].hostName, 'Custom');
  assert.equal(bookings[0].hostSlug, 'host-one');
  assert.equal(bookings[1].hostName, 'Host One');
  assert.equal(bookings[1].hostSlug, 'host-one');
  assert.equal(bookings[2].hostName, 'Freelancer');
  assert.equal(bookings[2].hostSlug, 'host-two');
  assert.equal(bookings[3].hostName, 'Freelancer');
  assert.equal(bookings[3].hostSlug, '');
  assert.equal(bookings[4].id, 'g2');
  assert.equal(bookings[4].hostName, 'Host One');
  assert.equal(bookings[4].hostSlug, 'host-one');
  assert.deepEqual(calls.profileReads, ['h1', 'h2', 'h3']);

  assert.equal(await service.claimBuyerBookings({}), 0);
  const claimCalls = makeDb(state);
  const claimService = createBuyerActivityService({
    getFirestore: () => claimCalls.firestore,
  });
  const claimed = await claimService.claimBuyerBookings({
    phoneHash: 'phone-hash',
    uid: 'u1',
    displayName: 'Buyer One',
  });
  assert.equal(claimed, 2);
  assert.equal(claimCalls.calls.batchCommits, 1);
  assert.deepEqual(
    claimCalls.calls.batchSets.map((row) => row.ref.path).sort(),
    ['g1', 'g2']
  );
  assert.ok(
    claimCalls.calls.batchSets.every(
      (row) =>
        row.data.buyerUid === 'u1' &&
        row.data.buyerName === 'Buyer One' &&
        row.options.merge === true &&
        !Number.isNaN(Date.parse(row.data.updatedAt))
    )
  );

  const saved = await service.listSavedFreelancers('u1');
  assert.deepEqual(
    saved.map((row) => row.id),
    ['s2', 's1']
  );

  const receipts = await service.listBuyerReceipts('u1');
  assert.deepEqual(
    receipts.map((row) => row.id),
    ['p2p_s_p1', 'p2p_r_p2', 'req_pr1']
  );
  assert.equal(receipts[0].amount, 300);
  assert.equal(receipts[0].label, 'Payment sent to freelancer');
  assert.equal(receipts[1].amount, 7);
  assert.equal(receipts[1].currency, 'USD');
  assert.equal(receipts[1].label, 'Payment received from client');
  assert.equal(receipts[2].label, 'Minute pack: Starter');

  const threads = await service.listSupportThreads('u1');
  assert.deepEqual(
    threads.map((row) => row.id),
    ['t2', 't1']
  );

  const messages = await service.supportThreadMessages('t1');
  assert.deepEqual(
    messages.map((row) => row.id),
    ['m1', 'm2']
  );
}

{
  const failingState = {
    ...state,
    failCollection: 'payment_requests',
  };
  const { firestore } = makeDb(failingState);
  const service = createBuyerActivityService({ getFirestore: () => firestore });
  const receipts = await service.listBuyerReceipts('u1');
  assert.deepEqual(
    receipts.map((row) => row.id),
    ['p2p_s_p1', 'p2p_r_p2']
  );
}

{
  const { firestore, calls } = makeDb({
    ...state,
    failProfile: 'h1',
  });
  const service = createBuyerActivityService({ getFirestore: () => firestore });
  const hydrated = await service.hydrateBookings([
    { id: 'x', hostUid: 'h1' },
  ]);
  assert.equal(hydrated[0].hostName, 'Freelancer');
  assert.equal(hydrated[0].hostSlug, '');
  assert.deepEqual(calls.profileReads, ['h1']);
}

console.log('buyer activity service checks passed');
