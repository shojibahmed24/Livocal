import assert from 'node:assert/strict';
import {
  bookingEmail,
  bookingReminderEmail,
  buyerContact,
  buyerEmail,
  emailConfigured,
  isEmail,
  paymentReceiptEmail,
  rechargeReceiptEmail,
  sendEmail,
  sendEmailOnce,
  supportReplyEmail,
  waitlistEmail,
} from '../services/email/index.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

await test('validates email addresses', async () => {
  assert.equal(isEmail('buyer@example.com'), true);
  assert.equal(isEmail('bad@'), false);
  assert.equal(isEmail(''), false);
});

await test('missing Resend key is a safe no-op', async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  assert.equal(emailConfigured(), false);
  const result = await sendEmail({
    to: 'buyer@example.com',
    subject: 'Hi',
    html: '<p>Hi</p>',
  });
  assert.deepEqual(result, { ok: false, reason: 'not_configured' });
});

await test('sends through Resend when configured', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.EMAIL_FROM = 'Livocal <hello@livocal.app>';
  let captured = null;
  const fakeFetch = async (url, options) => {
    captured = { url, options, body: JSON.parse(options.body) };
    return {
      ok: true,
      status: 200,
      text: async () => '{"id":"mail_1"}',
    };
  };
  const result = await sendEmail({
    to: 'buyer@example.com',
    subject: 'Booking confirmed',
    html: '<p>Confirmed</p>',
    tag: 'booking_confirmed',
    fetchImpl: fakeFetch,
  });
  assert.equal(result.ok, true);
  assert.equal(captured.url, 'https://api.resend.com/emails');
  assert.equal(captured.body.to[0], 'buyer@example.com');
  assert.equal(captured.body.from, process.env.EMAIL_FROM);
  assert.equal(captured.body.tags[0].value, 'booking_confirmed');
});

await test('provider errors fail closed', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.EMAIL_FROM = 'hello@livocal.app';
  const result = await sendEmail({
    to: 'buyer@example.com',
    subject: 'Hi',
    html: 'Hi',
    fetchImpl: async () => ({ ok: false, status: 422, text: async () => 'bad' }),
  });
  assert.deepEqual(result, { ok: false, reason: 'http_422' });
});

await test('templates cover waitlist, booking and support', async () => {
  const waitlist = waitlistEmail('bn');
  assert.match(waitlist.subject, /Livocal/);
  const booking = bookingEmail({
    kind: 'confirmed',
    hostName: 'Rahim',
    startAt: '2026-12-02T10:00:00Z',
    link: 'https://livocal.app/buyer/bookings/1',
  });
  assert.equal(booking.subject, 'Booking confirmed');
  assert.match(booking.html, /Rahim/);
  const support = supportReplyEmail({ subject: 'Payment', link: 'https://x' });
  assert.equal(support.subject, 'Livocal support replied');
});

await test('localizes booking, support and RTL copy', async () => {
  const bn = bookingEmail({
    kind: 'confirmed',
    hostName: 'Rahim',
    startAt: '2026-12-02T10:00:00Z',
    link: 'https://livocal.app/x',
    locale: 'bn',
  });
  assert.equal(bn.subject, 'বুকিং কনফার্ম হয়েছে');
  const ar = bookingEmail({
    kind: 'cancelled',
    hostName: 'Rahim',
    startAt: '2026-12-02T10:00:00Z',
    link: 'https://livocal.app/x',
    locale: 'ar',
  });
  assert.match(ar.html, /dir="rtl"/);
  const support = supportReplyEmail({
    subject: 'Payment',
    link: 'https://x',
    locale: 'es',
  });
  assert.match(support.subject, /soporte/i);
});

await test('builds payment, recharge, trial and reminder receipts', async () => {
  const payment = paymentReceiptEmail({
    minutes: 60,
    amount: 1200,
    currency: 'BDT',
    method: 'bKash',
    reference: 'TRX123',
    locale: 'bn',
  });
  assert.match(payment.subject, /রিসিপ্ট/);
  const recharge = rechargeReceiptEmail({
    minutes: 20,
    amount: 0,
    method: 'Admin Manual Credit',
    reference: 'tx_1',
  });
  assert.equal(recharge.subject, 'Recharge receipt');
  const trial = rechargeReceiptEmail({ trial: true, minutes: 20, locale: 'fr' });
  assert.match(trial.subject, /Essai gratuit/);
  const reminder = bookingReminderEmail({
    hostName: 'Rahim',
    startAt: '2026-12-02T10:00:00Z',
    link: 'https://livocal.app/x',
    locale: 'de',
  });
  assert.match(reminder.subject, /Buchungserinnerung/);
});

await test('buyerContact returns email and language', async () => {
  const fake = {
    collection: (name) => ({
      doc: () => ({
        get: async () =>
          name === 'buyers'
            ? { exists: true, data: () => ({ email: 'B@Example.com', language: 'bn' }) }
            : { exists: false, data: () => ({}) },
      }),
    }),
  };
  const contact = await buyerContact(fake, 'u1');
  assert.equal(contact.email, 'b@example.com');
  assert.equal(contact.locale, 'bn');
});

await test('buyerEmail only returns a valid stored email', async () => {
  const fake = (data) => ({
    collection: () => ({
      doc: () => ({
        get: async () => ({ exists: Boolean(data), data: () => data }),
      }),
    }),
  });
  assert.equal(await buyerEmail(fake({ email: 'B@Example.com' }), 'u1'), 'b@example.com');
  assert.equal(await buyerEmail(fake({ email: 'nope' }), 'u1'), '');
});

await test('dedupes repeated notifications', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.EMAIL_FROM = 'hello@livocal.app';
  const logs = new Map();
  const fakeDb = {
    collection: () => ({
      doc: (id) => ({
        create: async (data) => {
          if (logs.has(id)) throw new Error('exists');
          logs.set(id, data);
        },
        set: async (data) => {
          logs.set(id, { ...(logs.get(id) || {}), ...data });
        },
      }),
    }),
  };
  let sends = 0;
  const fakeFetch = async () => {
    sends += 1;
    return { ok: true, status: 200, text: async () => '{}' };
  };
  const first = await sendEmailOnce({
    firestore: fakeDb,
    dedupeKey: 'booking_1_confirmed',
    to: 'buyer@example.com',
    subject: 'Confirmed',
    html: 'ok',
    fetchImpl: fakeFetch,
  });
  const second = await sendEmailOnce({
    firestore: fakeDb,
    dedupeKey: 'booking_1_confirmed',
    to: 'buyer@example.com',
    subject: 'Confirmed',
    html: 'ok',
    fetchImpl: fakeFetch,
  });
  assert.equal(first.ok, true);
  assert.equal(second.skipped, 'duplicate');
  assert.equal(sends, 1);
  assert.equal(logs.get('booking_1_confirmed').status, 'sent');
});

console.log(`\n${passed} email checks passed`);
