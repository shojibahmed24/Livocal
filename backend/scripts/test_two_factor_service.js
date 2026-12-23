import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  TWO_FACTOR_CHALLENGES,
  TWO_FACTOR_COLLECTION,
  createTwoFactorService,
} from '../services/account/two_factor.js';

assert.equal(TWO_FACTOR_COLLECTION, 'account_security');
assert.equal(TWO_FACTOR_CHALLENGES, 'twofa_challenges');

function makeDb(docs) {
  const calls = { gets: [], updates: [], collection: [] };
  const firestore = {
    collection(name) {
      calls.collection.push(name);
      assert.equal(name, TWO_FACTOR_COLLECTION);
      return {
        doc(uid) {
          return {
            async get() {
              calls.gets.push(uid);
              const data = docs[uid];
              return {
                exists: data !== undefined,
                data: () => ({ ...(data || {}) }),
              };
            },
            async update(patch) {
              calls.updates.push({ uid, patch });
            },
          };
        },
      };
    },
  };
  return { firestore, calls };
}

const expectedHash = (uid, code) =>
  crypto
    .createHash('sha256')
    .update(`${uid}:${String(code || '').trim().toUpperCase()}`)
    .digest('hex');

const fieldValue = {
  arrayRemove: (hash) => ({ __arrayRemove: hash }),
};

{
  let calls = 0;
  const service = createTwoFactorService({
    getFirestore: () => null,
    verifyTotpCode: () => {
      calls += 1;
      return true;
    },
  });
  assert.equal(await service.isTwoFactorEnabled('u1'), false);
  assert.equal(await service.verifySecondFactor('u1', '123456'), false);
  assert.equal(calls, 0);
}

{
  const docs = {
    u1: { enabled: true, secret: 'SECRET', recoveryHashes: [] },
    u2: { enabled: false },
    u3: { enabled: true, secret: 'S3', recoveryHashes: ['not-matching'] },
  };
  const { firestore, calls } = makeDb(docs);
  const warnings = [];
  const verifyCalls = [];
  const service = createTwoFactorService({
    getFirestore: () => firestore,
    verifyTotpCode: (secret, code, options) => {
      verifyCalls.push([secret, code, options]);
      return secret === 'SECRET' && code === '111111';
    },
    fieldValue,
    logger: { warn: (...args) => warnings.push(args) },
  });

  assert.equal(service.twoFactorDoc('u1').constructor, Object);
  assert.equal(service.recoveryCodeHash('u1', ' ab-cd '), expectedHash('u1', 'ab-cd'));

  assert.equal(await service.isTwoFactorEnabled('u1'), true);
  assert.equal(await service.isTwoFactorEnabled('u2'), false);
  assert.equal(await service.isTwoFactorEnabled('missing'), false);

  assert.equal(await service.verifySecondFactor('u1', '111111'), true);
  assert.deepEqual(verifyCalls[0], ['SECRET', '111111', { window: 2 }]);

  const recoveryCode = 'abcd-efgh';
  docs.u1.recoveryHashes = [expectedHash('u1', recoveryCode)];
  assert.equal(await service.verifySecondFactor('u1', recoveryCode), true);
  assert.deepEqual(calls.updates, [
    {
      uid: 'u1',
      patch: {
        recoveryHashes: {
          __arrayRemove: expectedHash('u1', recoveryCode),
        },
      },
    },
  ]);

  const beforeWarnings = warnings.length;
  assert.equal(await service.verifySecondFactor('missing', '111111'), false);
  assert.ok(
    warnings[beforeWarnings][0].includes('no security document')
  );
  assert.equal(await service.verifySecondFactor('u2', '111111'), false);
  assert.ok(
    warnings[beforeWarnings + 1][0].includes('2FA not enabled')
  );
  assert.equal(await service.verifySecondFactor('u3', '999999'), false);
  const invalidWarn = warnings[warnings.length - 1];
  assert.ok(invalidWarn[0].includes('invalid TOTP/recovery code'));
  assert.equal(invalidWarn[1], 'u3');
  assert.equal(invalidWarn[2], 'codeLength=6');
  assert.equal(invalidWarn[3], 'hasSecret=true');
  assert.equal(invalidWarn[4], 'recoveryCodes=1');

  const demo = createTwoFactorService({
    getFirestore: () => firestore,
    verifyTotpCode: () => false,
    fieldValue,
      logger: { warn() {} },
  });
  assert.equal(await demo.verifySecondFactor('u3', ''), false);
}

console.log('two-factor service checks passed');
