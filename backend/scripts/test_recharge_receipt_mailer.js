import assert from 'node:assert/strict';
import { createRechargeReceiptMailer } from '../services/email/recharge_receipt.js';

{
  const calls = { contact: [], template: [], send: [] };
  const db = { name: 'db' };
  const mailer = createRechargeReceiptMailer({
    getFirestore: () => db,
    buyerContactFn: async (...args) => {
      calls.contact.push(args);
      return { email: 'buyer@example.com', locale: 'bn' };
    },
    rechargeReceiptEmailFn: (options) => {
      calls.template.push(options);
      return {
        subject: 'Receipt',
        html: '<p>Receipt</p>',
        text: 'Receipt',
        tag: 'recharge',
      };
    },
    sendEmailOnceFn: async (options) => {
      calls.send.push(options);
    },
    logger: { warn() { throw new Error('unexpected warn'); } },
  });

  await mailer.emailRechargeReceipt({
    uid: 'u1',
    minutes: 60,
    amount: 1200,
    reference: 'REF1',
    dedupeKey: 'recharge-u1-REF1',
  });

  assert.deepEqual(calls.contact, [[db, 'u1']]);
  assert.deepEqual(calls.template, [
    {
      minutes: 60,
      amount: 1200,
      currency: 'BDT',
      method: 'Livocal',
      reference: 'REF1',
      trial: false,
      locale: 'bn',
    },
  ]);
  assert.deepEqual(calls.send, [
    {
      firestore: db,
      dedupeKey: 'recharge-u1-REF1',
      to: 'buyer@example.com',
      subject: 'Receipt',
      html: '<p>Receipt</p>',
      text: 'Receipt',
      tag: 'recharge',
    },
  ]);
}

{
  let sent = false;
  const mailer = createRechargeReceiptMailer({
    getFirestore: () => ({}),
    buyerContactFn: async () => ({ email: '', locale: 'en' }),
    rechargeReceiptEmailFn: () => {
      throw new Error('should not build template');
    },
    sendEmailOnceFn: async () => {
      sent = true;
    },
  });
  await mailer.emailRechargeReceipt({ uid: 'u1', minutes: 1, amount: 1 });
  assert.equal(sent, false);
}

{
  const warnings = [];
  let templateCalls = 0;
  const mailer = createRechargeReceiptMailer({
    getFirestore: () => ({}),
    buyerContactFn: async () => ({ email: 'x@example.com', locale: 'en' }),
    rechargeReceiptEmailFn: () => {
      templateCalls += 1;
      return { subject: 's', html: 'h', text: 't', tag: 'g' };
    },
    sendEmailOnceFn: async () => {
      throw new Error('smtp down');
    },
    logger: { warn: (...args) => warnings.push(args) },
  });
  await mailer.emailRechargeReceipt({
    uid: 'u2',
    minutes: 5,
    amount: 100,
    trial: true,
  });
  assert.equal(templateCalls, 1);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], '[Email] recharge receipt failed:');
  assert.equal(warnings[0][1], 'smtp down');
}

{
  const warnings = [];
  const mailer = createRechargeReceiptMailer({
    getFirestore: () => ({}),
    buyerContactFn: async () => {
      throw new Error('contact lookup failed');
    },
    logger: { warn: (...args) => warnings.push(args) },
  });
  await mailer.emailRechargeReceipt({ uid: 'u3', minutes: 5, amount: 100 });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][1], 'contact lookup failed');
}

console.log('recharge receipt mailer checks passed');
