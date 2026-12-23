import assert from 'node:assert/strict';
import { createBookingReminderJob } from '../services/booking/reminders.js';

const NOW = Date.parse('2026-01-02T00:00:00.000Z');
const db = { name: 'db' };

function makeReminderHarness(overrides = {}) {
  const calls = {
    send: [],
    contact: [],
    template: [],
    query: 0,
  };
  const docs = [
    [
      'past',
      {
        status: 'confirmed',
        startAt: '2026-01-01T23:00:00.000Z',
      },
    ],
    [
      'too-far',
      {
        status: 'confirmed',
        startAt: '2026-01-04T00:00:00.000Z',
      },
    ],
    ['invalid', { status: 'confirmed', startAt: 'not-a-date' }],
    [
      'guest',
      {
        status: 'confirmed',
        startAt: '2026-01-02T05:00:00.000Z',
        guestContact: 'guest@example.com',
        locale: 'bn',
        hostName: 'Host',
      },
    ],
    [
      'buyer',
      {
        status: 'confirmed',
        startAt: '2026-01-02T06:00:00.000Z',
        guestContact: 'not-an-email',
        buyerUid: 'u2',
      },
    ],
    [
      'no-contact',
      {
        status: 'confirmed',
        startAt: '2026-01-02T07:00:00.000Z',
        buyerUid: 'u3',
      },
    ],
    [
      'send-fails',
      {
        status: 'confirmed',
        startAt: '2026-01-02T08:00:00.000Z',
        guestContact: 'fail@example.com',
      },
    ],
  ];
  const deps = {
    getFirestore: () => db,
    emailConfigured: () => true,
    isEmail: (value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(value || '')),
    buyerContact: async (firestore, uid) => {
      calls.contact.push([firestore, uid]);
      if (uid === 'u2') return { email: 'buyer@example.com', locale: 'en' };
      return { email: '', locale: 'en' };
    },
    bookingReminderEmail: (options) => {
      calls.template.push(options);
      return {
        subject: `Reminder ${options.link}`,
        html: '<p>r</p>',
        text: 'r',
        tag: 'reminder',
      };
    },
    publicUrl: (path) => `https://livocal.app${path}`,
    sendEmailOnce: async (options) => {
      calls.send.push(options);
      if (options.to === 'fail@example.com') throw new Error('smtp');
    },
    now: () => NOW,
    logger: { warn() {} },
    ...overrides,
  };
  deps.__firestore = {
    collection(name) {
      assert.equal(name, 'bookings');
      return {
        where(field, op, value) {
          assert.equal(field, 'status');
          assert.equal(op, '==');
          assert.equal(value, 'confirmed');
          return {
            limit(limit) {
              assert.equal(limit, 500);
              return {
                async get() {
                  calls.query += 1;
                  return {
                    docs: docs.map(([id, data]) => ({
                      id,
                      data: () => ({ ...data }),
                    })),
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  if (!overrides.getFirestore) {
    deps.getFirestore = () => deps.__firestore;
  }
  const job = createBookingReminderJob(deps);
  return { job, calls, deps, firestore: deps.__firestore };
}

{
  const noDb = makeReminderHarness({ getFirestore: () => null });
  await noDb.job.runBookingReminderJob();
  assert.equal(noDb.calls.query, 0);

  const disabled = makeReminderHarness({ emailConfigured: () => false });
  await disabled.job.runBookingReminderJob();
  assert.equal(disabled.calls.query, 0);
}

{
  const { job, calls, firestore } = makeReminderHarness();
  await job.runBookingReminderJob();
  assert.equal(calls.query, 1);
  assert.deepEqual(
    calls.send.map((row) => row.to),
    ['guest@example.com', 'buyer@example.com', 'fail@example.com']
  );
  assert.deepEqual(
    calls.contact.map((row) => row[1]),
    ['u2', 'u3']
  );
  assert.equal(calls.template.length, 3);
  assert.deepEqual(calls.template[0], {
    hostName: 'Host',
    startAt: '2026-01-02T05:00:00.000Z',
    link: 'https://livocal.app/buyer/bookings/guest',
    locale: 'bn',
  });
  assert.equal(calls.template[1].locale, 'en');
  assert.equal(calls.template[1].hostName, 'Freelancer');
  assert.deepEqual(calls.send[0], {
    firestore,
    dedupeKey: 'booking_reminder_guest_2026-01-02',
    to: 'guest@example.com',
    subject: 'Reminder https://livocal.app/buyer/bookings/guest',
    html: '<p>r</p>',
    text: 'r',
    tag: 'reminder',
  });
}

{
  const warnings = [];
  const harness = makeReminderHarness({
    logger: { warn: (...args) => warnings.push(args) },
    getFirestore: () => ({
      collection() {
        return {
          where() {
            return {
              limit() {
                return {
                  async get() {
                    throw new Error('query failed');
                  },
                };
              },
            };
          },
        };
      },
    }),
  });
  await harness.job.runBookingReminderJob();
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], '[Email] booking reminder job failed:');
  assert.equal(warnings[0][1], 'query failed');
}

console.log('booking reminder job checks passed');
