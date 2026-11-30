import assert from 'node:assert/strict';

const { zonedWallTimeToUtc } = await import('../services/buyer/timezone.js');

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

test('invalid input fails closed', () => {
  assert.equal(zonedWallTimeToUtc('nope', '10:00', 'Asia/Dhaka'), null);
  assert.equal(zonedWallTimeToUtc('2026-12-01', '25:00', 'Asia/Dhaka'), null);
  assert.equal(zonedWallTimeToUtc('2026-12-01', '10:00', 'Not/AZone'), null);
  assert.equal(
    zonedWallTimeToUtc('2026-03-08', '02:30', 'America/New_York'),
    null
  );
});

console.log(`\n${passed} checks passed`);
