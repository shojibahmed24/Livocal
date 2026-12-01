import assert from 'node:assert/strict';
import { csvCell, toCsv, csvFilename, cutoffIso } from '../services/admin/csv.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

test('quotes plain text and escapes quotes', () => {
  assert.equal(csvCell('hello'), '"hello"');
  assert.equal(csvCell('a"b'), '"a""b"');
});

test('keeps numbers numeric', () => {
  assert.equal(csvCell(-12.5), '"-12.5"');
  assert.equal(csvCell(500), '"500"');
});

test('defuses spreadsheet formulas', () => {
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
  assert.equal(csvCell('+8801712345678'), '"\'+8801712345678"');
  assert.equal(csvCell('@SUM(A1)'), '"\'@SUM(A1)"');
});

test('toCsv adds BOM, header and CRLF rows', () => {
  const csv = toCsv(['a', 'b'], [['1', '2'], ['3', '4']]);
  assert.ok(csv.startsWith('\uFEFF"a","b"\r\n'));
  assert.ok(csv.endsWith('"3","4"\r\n'));
});

test('empty rows still produce a header', () => {
  const csv = toCsv(['x'], []);
  assert.equal(csv, '\uFEFF"x"\r\n');
});

test('filename is dated and safe', () => {
  assert.equal(
    csvFilename('ledger', new Date('2026-12-01T10:00:00Z')),
    'livocal-ledger-2026-12-01.csv'
  );
});

test('cutoff handles all-time, days and bad input', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  assert.equal(cutoffIso(0, now), '');
  assert.equal(cutoffIso(7, now), '2026-11-24T00:00:00.000Z');
  assert.equal(cutoffIso('bad', now), '');
  assert.equal(cutoffIso(9999, now), new Date(now - 365 * 86400000).toISOString());
});

console.log(`\n${passed} CSV checks passed`);
