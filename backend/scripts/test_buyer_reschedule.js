import assert from 'node:assert/strict';

const { safeTimeZone, zonedWallTimeToUtc } = await import(
  '../services/buyer/timezone.js'
);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

test('Dhaka wall time converts to UTC', () => {
  const result = zonedWallTimeToUtc('2026-12-01', '10:30', 'Asia/Dhaka');
  assert.equal(result.toISOString(), '2026-12-01T04:30:00.000Z');
});

test('New York summer and winter offsets', () => {
  assert.equal(
    zonedWallTimeToUtc('2026-07-01', '10:00', 'America/New_York').toISOString(),
    '2026-07-01T14:00:00.000Z'
  );
  assert.equal(
    zonedWallTimeToUtc('2026-12-01', '10:00', 'America/New_York').toISOString(),
    '2026-12-01T15:00:00.000Z'
  );
});

test('safeTimeZone falls back to Dhaka for a bad zone', () => {
  assert.equal(safeTimeZone('Not/AZone'), 'Asia/Dhaka');
  assert.equal(safeTimeZone(''), 'Asia/Dhaka');
  assert.equal(safeTimeZone('America/New_York'), 'America/New_York');
});

test('invalid input fails closed', () => {
  assert.equal(zonedWallTimeToUtc('nope', '10:00', 'Asia/Dhaka'), null);
  assert.equal(zonedWallTimeToUtc('2026-12-01', '25:00', 'Asia/Dhaka'), null);
  assert.equal(zonedWallTimeToUtc('2026-12-01', '10:00', 'Not/AZone'), null);
  assert.equal(
    zonedWallTimeToUtc('2026-03-08', '02:30', 'America/New_York'),
    null
  );
});

const { validateReschedule } = await import(
  '../services/buyer/reschedule.js'
);

const now = Date.UTC(2026, 11, 1, 0, 0, 0);
const booking = {
  id: 'b1',
  status: 'confirmed',
  startAt: '2026-12-02T04:00:00.000Z',
  endAt: '2026-12-02T05:00:00.000Z',
};
const requestedStart = new Date('2026-12-03T04:00:00.000Z');
const requestedEnd = new Date('2026-12-03T05:00:00.000Z');
const valid = {
  booking,
  requestedStartAt: requestedStart,
  requestedEndAt: requestedEnd,
  now,
  conflicts: [],
};

test('accepts a valid future slot', () => {
  const result = validateReschedule(valid);
  assert.equal(result.ok, true);
  assert.equal(result.requestedStartAt.toISOString(), requestedStart.toISOString());
});

test('rejects cancelled and pending-request bookings', () => {
  assert.equal(
    validateReschedule({ ...valid, booking: { ...booking, status: 'cancelled' } })
      .reason,
    'cancelled'
  );
  assert.equal(
    validateReschedule({
      ...valid,
      booking: { ...booking, rescheduleStatus: 'pending' },
    }).reason,
    'pending'
  );
});

test('rejects past times, wrong duration and overlap', () => {
  assert.equal(
    validateReschedule({
      ...valid,
      requestedStartAt: new Date('2026-11-30T04:00:00.000Z'),
      requestedEndAt: new Date('2026-11-30T05:00:00.000Z'),
    }).reason,
    'too_soon'
  );
  assert.equal(
    validateReschedule({
      ...valid,
      requestedEndAt: new Date('2026-12-03T06:00:00.000Z'),
    }).reason,
    'duration'
  );
  assert.equal(
    validateReschedule({
      ...valid,
      conflicts: [
        {
          id: 'b2',
          status: 'confirmed',
          startAt: '2026-12-03T04:30:00.000Z',
          endAt: '2026-12-03T05:30:00.000Z',
        },
      ],
    }).reason,
    'slot_taken'
  );
});

test('rejects a booking that is already in the past', () => {
  assert.equal(
    validateReschedule({
      ...valid,
      booking: {
        ...booking,
        startAt: '2026-11-01T04:00:00.000Z',
        endAt: '2026-11-01T05:00:00.000Z',
      },
    }).reason,
    'past'
  );
});

test('a pending request on another booking blocks the slot', () => {
  assert.equal(
    validateReschedule({
      ...valid,
      conflicts: [
        {
          id: 'b2',
          status: 'confirmed',
          rescheduleStatus: 'pending',
          startAt: '2026-12-02T04:00:00.000Z',
          endAt: '2026-12-02T05:00:00.000Z',
          requestedStartAt: '2026-12-03T04:30:00.000Z',
          requestedEndAt: '2026-12-03T05:30:00.000Z',
        },
      ],
    }).reason,
    'slot_taken'
  );
});

test('rejects malformed times', () => {
  assert.equal(
    validateReschedule({
      ...valid,
      requestedStartAt: 'not-a-date',
      requestedEndAt: requestedEnd,
    }).reason,
    'invalid_time'
  );
});

const { renderBookingDetail, renderBookings } = await import(
  '../pages/buyer_pages.js'
);

const buyer = { timezone: 'Asia/Dhaka', unreadNotifications: 0 };
const baseBooking = {
  id: 'b1',
  hostName: 'Host',
  hostSlug: '',
  status: 'confirmed',
  startAt: '2030-12-02T04:00:00.000Z',
  endAt: '2030-12-02T05:00:00.000Z',
  note: '',
  buyerUid: 'u1',
};

test('booking detail shows the reschedule form in the buyer timezone', () => {
  const html = renderBookingDetail({
    buyer,
    csrf: 'csrf',
    booking: baseBooking,
    lang: 'en',
  });
  assert.match(html, /Request a new time/);
  assert.match(html, /name="newDate"/);
  assert.match(html, /name="newTime"/);
  assert.match(html, /Asia\/Dhaka/);
});

test('pending request replaces the form and shows the requested time', () => {
  const html = renderBookingDetail({
    buyer,
    csrf: 'csrf',
    booking: {
      ...baseBooking,
      rescheduleStatus: 'pending',
      requestedStartAt: '2030-12-03T04:00:00.000Z',
      requestedEndAt: '2030-12-03T05:00:00.000Z',
      rescheduleNote: 'Morning please',
    },
    lang: 'en',
  });
  assert.match(html, /You requested a new time/);
  assert.match(html, /Morning please/);
  assert.match(html, /reschedule\/cancel/);
  assert.doesNotMatch(html, /name="newDate"/);
});

test('past bookings do not show the reschedule form', () => {
  const html = renderBookingDetail({
    buyer,
    csrf: 'csrf',
    booking: {
      ...baseBooking,
      startAt: '2020-01-01T04:00:00.000Z',
      endAt: '2020-01-01T05:00:00.000Z',
    },
    lang: 'en',
  });
  assert.doesNotMatch(html, /name="newDate"/);
  assert.match(html, /already in the past/);
});

test('bookings list shows a pending reschedule line', () => {
  const html = renderBookings({
    buyer,
    csrf: 'csrf',
    bookings: [
      {
        ...baseBooking,
        rescheduleStatus: 'pending',
        requestedStartAt: '2030-12-03T04:00:00.000Z',
      },
    ],
    lang: 'en',
  });
  assert.match(html, /Reschedule pending/);
});

console.log(`\n${passed} checks passed`);
