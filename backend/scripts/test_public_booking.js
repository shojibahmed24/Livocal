import assert from 'node:assert/strict';
import {
  computeBookingDays,
  loadHostBySlug,
  loadRecentReviews,
} from '../services/booking/public.js';
import { createProfileViewThrottle } from '../services/profiles/view_throttle.js';

function docSnap(data) {
  return {
    exists: data !== undefined && data !== null,
    data: () => ({ ...(data || {}) }),
  };
}

function makeDb({
  slugClaims = {},
  profiles = {},
  users = {},
  availability = {},
  bookings = [],
  reviews = [],
} = {}) {
  return {
    collection(name) {
      return {
        doc(id) {
          if (name === 'profiles_slug') {
            return { get: async () => docSnap(slugClaims[id]) };
          }
          if (name === 'profiles') {
            return { get: async () => docSnap(profiles[id]) };
          }
          if (name === 'users') {
            return {
              async get() {
                if (users[id]?.__throw) throw new Error('user read failed');
                return docSnap(users[id]);
              },
              collection(sub) {
                assert.equal(sub, 'availability');
                return {
                  get: async () => ({
                    docs: Object.entries(availability[id] || {}).map(
                      ([docId, data]) => ({
                        id: docId,
                        data: () => ({ ...data }),
                      })
                    ),
                  }),
                };
              },
            };
          }
          throw new Error(`unexpected doc read: ${name}/${id}`);
        },
        where(field, op, value) {
          assert.equal(op, '==');
          return {
            async get() {
              const rows =
                name === 'bookings'
                  ? bookings
                  : name === 'reviews'
                    ? reviews
                    : [];
              return {
                docs: rows
                  .filter((row) => row[field] === value)
                  .map((row) => ({ data: () => ({ ...row }) })),
              };
            },
          };
        },
      };
    },
  };
}

assert.equal(await loadHostBySlug(null, 'alice'), null);
const db = makeDb({
  slugClaims: {
    alice: { uid: 'u1' },
    hidden: { uid: 'u2' },
    empty: {},
  },
  profiles: {
    u1: { published: true, displayName: 'Alice' },
    u2: { published: false, displayName: 'Hidden' },
  },
});
assert.deepEqual(await loadHostBySlug(db, ' Alice '), {
  uid: 'u1',
  slug: 'alice',
  profile: { published: true, displayName: 'Alice' },
});
assert.equal(await loadHostBySlug(db, 'ab'), null);
assert.equal(await loadHostBySlug(db, 'missing'), null);
assert.equal(await loadHostBySlug(db, 'empty'), null);
assert.equal(await loadHostBySlug(db, 'hidden'), null);

const bookingDb = makeDb({
  availability: {
    u1: {
      7: {
        enabled: true,
        timezone: 'UTC',
        slots: [{ start: '13:00', end: '16:00' }],
      },
    },
  },
  bookings: [
    {
      hostUid: 'u1',
      status: 'confirmed',
      startAt: '2026-01-04T13:00:00.000Z',
      endAt: '2026-01-04T14:00:00.000Z',
    },
    {
      hostUid: 'u1',
      status: 'cancelled',
      startAt: '2026-01-04T14:00:00.000Z',
      endAt: '2026-01-04T15:00:00.000Z',
    },
    {
      hostUid: 'other',
      status: 'confirmed',
      startAt: '2026-01-04T15:00:00.000Z',
      endAt: '2026-01-04T16:00:00.000Z',
    },
  ],
});
const days = await computeBookingDays(
  bookingDb,
  'u1',
  Date.parse('2026-01-04T12:00:00.000Z')
);
assert.equal(days.length, 2);
assert.equal(days[0].date, '2026-01-04');
assert.deepEqual(
  days[0].slots.map((slot) => [slot.start, slot.end]),
  [
    ['14:00', '15:00'],
    ['15:00', '16:00'],
  ]
);
assert.equal(days[0].slots[0].startAt, '2026-01-04T14:00:00.000Z');
assert.equal(days[1].date, '2026-01-11');
assert.deepEqual(
  days[1].slots.map((slot) => slot.start),
  ['13:00', '14:00', '15:00']
);

const reviewDb = makeDb({
  reviews: [
    {
      targetUid: 'u1',
      raterUid: 'u2',
      rating: 5,
      createdAt: '2026-01-01',
      comment: 'Great',
    },
    {
      targetUid: 'u1',
      raterUid: 'u3',
      rating: 4,
      createdAt: '2026-01-03',
      comment: 'Good',
    },
    {
      targetUid: 'u1',
      raterUid: 'u4',
      rating: 3,
      createdAt: '2026-01-02',
      comment: 'Okay',
    },
    {
      targetUid: 'u1',
      raterUid: 'u5',
      rating: 0,
      createdAt: '2026-01-04',
      comment: 'Hidden',
    },
    {
      targetUid: 'u1',
      raterUid: 'u2',
      rating: 2,
      createdAt: '2025-12-31',
      comment: 'Old',
    },
    {
      targetUid: 'u2',
      raterUid: 'u2',
      rating: 5,
      createdAt: '2026-01-05',
      comment: 'Other',
    },
  ],
  users: {
    u2: { name: 'Alice Smith' },
    u3: { name: 'Bob' },
    u4: { __throw: true },
  },
});
assert.deepEqual(await loadRecentReviews(reviewDb, 'u1'), [
  { name: 'Bob', rating: 4, comment: 'Good' },
  { name: 'Client', rating: 3, comment: 'Okay' },
  { name: 'Alice S.', rating: 5, comment: 'Great' },
]);

const throttle = createProfileViewThrottle();
assert.equal(throttle(''), false);
assert.equal(throttle('1.2.3.4', 1_000_000), true);
assert.equal(throttle('1.2.3.4', 1_000_000 + 10 * 60 * 1000), false);
assert.equal(throttle('1.2.3.4', 1_000_000 + 10 * 60 * 1000 + 1), true);

const bounded = createProfileViewThrottle({ maxEntries: 1, windowMs: 1000 });
assert.equal(bounded('a', 100000), true);
assert.equal(bounded('b', 100000), true);
assert.equal(bounded('b', 100000), false);
assert.equal(bounded('a', 100000), true);

const pruning = createProfileViewThrottle({ maxEntries: 2, windowMs: 1000 });
assert.equal(pruning('old1', 100000), true);
assert.equal(pruning('old2', 100100), true);
assert.equal(pruning('new', 200000), true);
assert.equal(pruning('new', 200001), false);

console.log('public booking / review / profile view throttle checks passed');
