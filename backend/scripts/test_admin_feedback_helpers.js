import assert from 'node:assert/strict';
import { filterAdminFeedback } from '../services/admin/feedback.js';
import { sanitizeBoundedNote } from '../services/validation.js';

const rows = [
  { id: '1', status: 'open', message: 'Cannot top up', userId: 'u1', platform: 'android' },
  { id: '2', status: 'resolved', message: 'Call echo', userId: 'u2', platform: 'ios' },
  { id: '3', message: 'General question', platform: 'web' },
];

assert.equal(filterAdminFeedback(rows).length, 3);
assert.deepEqual(
  filterAdminFeedback(rows, { status: 'open' }).map((r) => r.id),
  ['1', '3'],
  'missing status defaults to open'
);
assert.deepEqual(
  filterAdminFeedback(rows, { status: 'resolved' }).map((r) => r.id),
  ['2']
);
assert.deepEqual(
  filterAdminFeedback(rows, { query: '  CALL  ' }).map((r) => r.id),
  ['2']
);
assert.deepEqual(
  filterAdminFeedback(rows, { query: 'android' }).map((r) => r.id),
  ['1'],
  'search covers platform too'
);
assert.deepEqual(filterAdminFeedback(null), []);

assert.equal(sanitizeBoundedNote(undefined), '');
assert.equal(sanitizeBoundedNote(null), '');
assert.equal(sanitizeBoundedNote('  hello  '), 'hello');
assert.equal(sanitizeBoundedNote('abcdef', 3), 'abc');
assert.equal(sanitizeBoundedNote(42), '42');

console.log('admin feedback/validation checks passed');
