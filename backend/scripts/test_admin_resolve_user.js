import assert from 'node:assert/strict';
import { resolveAdminUserUid } from '../services/admin/resolve_user.js';

function makeFirestore({ directUsers = [], queryMatches = [] } = {}) {
  const calls = { direct: [], queries: [], limits: [] };
  const direct = new Set(directUsers);
  const firestore = {
    collection(name) {
      assert.equal(name, 'users');
      return {
        doc(id) {
          calls.direct.push(id);
          return {
            async get() {
              return { exists: direct.has(id) };
            },
          };
        },
        where(field, op, value) {
          assert.equal(op, '==');
          calls.queries.push([field, value]);
          return {
            limit(count) {
              calls.limits.push(count);
              return {
                async get() {
                  const match = queryMatches.find(
                    (row) => row.field === field && row.value === value
                  );
                  return {
                    empty: !match,
                    docs: match ? [{ id: match.id }] : [],
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  return { firestore, calls };
}

{
  const { firestore, calls } = makeFirestore();
  assert.equal(
    await resolveAdminUserUid({ firestore, auth: null, userId: '   ' }),
    ''
  );
  assert.equal(
    await resolveAdminUserUid({ firestore: null, auth: null, phone: '017' }),
    ''
  );
  assert.deepEqual(calls.direct, []);
}

{
  const { firestore, calls } = makeFirestore({
    directUsers: ['uid-1'],
  });
  const auth = {
    async getUserByPhoneNumber() {
      throw new Error('auth should not be called for direct UID');
    },
  };
  assert.equal(
    await resolveAdminUserUid({ firestore, auth, userId: ' uid-1 ' }),
    'uid-1'
  );
  assert.deepEqual(calls.direct, ['uid-1']);
  assert.deepEqual(calls.queries, []);
}

{
  const { firestore, calls } = makeFirestore();
  let authCalled = false;
  const auth = {
    async getUserByPhoneNumber() {
      authCalled = true;
      return { uid: 'should-not-happen' };
    },
  };
  assert.equal(
    await resolveAdminUserUid({ firestore, auth, userId: '12345' }),
    ''
  );
  assert.deepEqual(calls.direct, ['12345']);
  assert.equal(authCalled, false);
  assert.deepEqual(calls.queries, []);
}

{
  const { firestore, calls } = makeFirestore();
  const authCalls = [];
  const auth = {
    async getUserByPhoneNumber(phone) {
      authCalls.push(phone);
      if (phone === '+8801712345678') return { uid: 'auth-u1' };
      return null;
    },
  };
  assert.equal(
    await resolveAdminUserUid({ firestore, auth, phone: '01712345678' }),
    'auth-u1'
  );
  assert.deepEqual(authCalls, ['+8801712345678']);
  assert.deepEqual(calls.queries, []);
}

{
  const { firestore } = makeFirestore();
  const authCalls = [];
  const auth = {
    async getUserByPhoneNumber(phone) {
      authCalls.push(phone);
      if (phone === '+8801712345678') throw new Error('not found');
      if (phone === '+1712345678') return { uid: 'auth-u2' };
      return null;
    },
  };
  assert.equal(
    await resolveAdminUserUid({ firestore, auth, phone: '1712345678' }),
    'auth-u2'
  );
  assert.deepEqual(authCalls, ['+8801712345678', '+1712345678']);
}

{
  const { firestore, calls } = makeFirestore();
  const authCalls = [];
  const auth = {
    async getUserByPhoneNumber(phone) {
      authCalls.push(phone);
      if (phone === '+8801712345678') return { uid: 'auth-u3' };
      return null;
    },
  };
  assert.equal(
    await resolveAdminUserUid({
      firestore,
      auth,
      phone: '+880 (171) 234-5678',
    }),
    'auth-u3'
  );
  assert.deepEqual(authCalls, ['+8801712345678']);
}

{
  const { firestore, calls } = makeFirestore({
    queryMatches: [
      {
        field: 'phone.formattedNumber',
        value: '+8801712345678',
        id: 'legacy-1',
      },
    ],
  });
  assert.equal(
    await resolveAdminUserUid({
      firestore,
      auth: null,
      phone: '01712345678',
    }),
    'legacy-1'
  );
  assert.deepEqual(calls.queries, [
    ['phone.number', '01712345678'],
    ['phone.formattedNumber', '01712345678'],
    ['phone.number', '+8801712345678'],
    ['phone.formattedNumber', '+8801712345678'],
  ]);
  assert.deepEqual(calls.limits, [1, 1, 1, 1]);
}

{
  const { firestore, calls } = makeFirestore({
    queryMatches: [
      {
        field: 'phone.formattedNumber',
        value: '+1712345678',
        id: 'legacy-2',
      },
    ],
  });
  assert.equal(
    await resolveAdminUserUid({
      firestore,
      auth: null,
      phone: '1712345678',
    }),
    'legacy-2'
  );
  assert.ok(
    calls.queries.some(
      ([field, value]) =>
        field === 'phone.formattedNumber' && value === '+1712345678'
    )
  );
}

{
  const { firestore, calls } = makeFirestore();
  assert.equal(
    await resolveAdminUserUid({
      firestore,
      auth: { async getUserByPhoneNumber() { return null; } },
      phone: '01712345678',
    }),
    ''
  );
  assert.equal(calls.queries.length, 4);
}

console.log('admin user resolution checks passed');
