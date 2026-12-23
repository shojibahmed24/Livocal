import assert from 'node:assert/strict';
import {
  bookingWeekday,
  expandWindows,
  fmtHm,
  hostDateString,
  hostTimeZone,
  parseHm,
  shortName,
  timeZoneOffsetMs,
  ymd,
  zonedToUtc,
} from '../services/booking/time.js';

assert.equal(parseHm('09:05'), 545);
assert.equal(parseHm('23:59'), 1439);
assert.equal(parseHm('24:00'), null);
assert.equal(parseHm('9:05'), null);
assert.equal(parseHm(''), null);

assert.equal(fmtHm(545), '09:05');
assert.equal(fmtHm(0), '00:00');

assert.equal(timeZoneOffsetMs(new Date('2026-01-01T00:00:00Z'), 'UTC'), 0);
assert.equal(
  zonedToUtc('2026-01-02', '09:30', 'UTC').toISOString(),
  '2026-01-02T09:30:00.000Z'
);
assert.equal(
  zonedToUtc('2026-01-02', '09:30', 'Asia/Dhaka').toISOString(),
  '2026-01-02T03:30:00.000Z'
);

const slots = expandWindows(
  { slots: [{ start: '09:00', end: '11:00' }, { start: '12:00', end: '12:30' }] },
  '2026-01-02',
  'UTC',
  60
);
assert.equal(slots.length, 2);
assert.deepEqual(
  slots.map((s) => [s.start, s.end, s.startAt.toISOString(), s.endAt.toISOString()]),
  [
    ['09:00', '10:00', '2026-01-02T09:00:00.000Z', '2026-01-02T10:00:00.000Z'],
    ['10:00', '11:00', '2026-01-02T10:00:00.000Z', '2026-01-02T11:00:00.000Z'],
  ]
);

const date = new Date('2026-01-04T12:00:00Z'); // Sunday
assert.equal(ymd(date), '2026-01-04');
assert.equal(bookingWeekday(date), 7);
assert.equal(hostDateString(date, 'UTC'), '2026-01-04');
assert.equal(hostTimeZone({}), 'UTC');
assert.equal(
  hostTimeZone({ mon: { timezone: 'Asia/Dhaka' }, tue: { timezone: 'UTC' } }),
  'Asia/Dhaka'
);
assert.equal(shortName(''), 'Client');
assert.equal(shortName('Alice'), 'Alice');
assert.equal(shortName('Alice Smith'), 'Alice S.');

console.log('booking time checks passed');
