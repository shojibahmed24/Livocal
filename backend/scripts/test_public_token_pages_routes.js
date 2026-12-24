import assert from 'node:assert/strict';
import { registerPublicTokenPageRoutes } from '../routes/public_token_pages.js';

function makeApp() {
  const routes = new Map();
  return {
    routes,
    get(path, ...handlers) {
      routes.set(`GET ${path}`, handlers[handlers.length - 1]);
    },
  };
}

function makeRes() {
  return {
    statusCode: 200,
    body: undefined,
    headers: {},
    locals: { cspNonce: 'nonce-123' },
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
  };
}

const token = 'tok1234567890abcdef';
const docs = new Map([
  [
    `public_invoices/${token}`,
    {
      number: 'INV-1',
      ownerName: 'Owner <x>',
      clientName: 'Client',
      currency: 'USD',
      items: [{ description: 'Work <b>', qty: 2, rate: 25 }],
      status: 'sent',
      taxPct: 10,
      discount: 0,
      total: 55,
      notes: 'Thanks',
    },
  ],
  [
    `public_proposals/${token}`,
    {
      ownerName: 'Owner',
      clientName: 'Client',
      headline: 'Website <build>',
      scope: 'Design\nBuild',
      price: '$100',
    },
  ],
]);

const firestoreDb = {
  collection(name) {
    return {
      doc(id) {
        return {
          async get() {
            const data = docs.get(`${name}/${id}`);
            return { exists: data !== undefined, data: () => data };
          },
        };
      },
    };
  },
};

const app = makeApp();
registerPublicTokenPageRoutes(app, { firestoreDb });

assert.deepEqual([...app.routes.keys()].sort(), [
  'GET /i/:token',
  'GET /pr/:token',
]);

// Missing Firestore returns 503 on both routes.
{
  const noDbApp = makeApp();
  registerPublicTokenPageRoutes(noDbApp, { firestoreDb: null });
  for (const [method, req] of [
    ['GET /i/:token', { params: { token } }],
    ['GET /pr/:token', { params: { token } }],
  ]) {
    const res = makeRes();
    await noDbApp.routes.get(method)(req, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body, 'unavailable');
  }
}

// Invalid and missing tokens return 404 without leaking document existence.
for (const path of ['GET /i/:token', 'GET /pr/:token']) {
  const invalidRes = makeRes();
  await app.routes.get(path)({ params: { token: 'SHORT' } }, invalidRes);
  assert.equal(invalidRes.statusCode, 404);
  assert.equal(invalidRes.body, 'Not found');

  const missingRes = makeRes();
  await app.routes.get(path)(
    { params: { token: 'aaaaaaaaaaaaaaaa' } },
    missingRes
  );
  assert.equal(missingRes.statusCode, 404);
  assert.equal(missingRes.body, 'Not found');
}

// Valid invoice renders escaped rows, totals and private no-store headers.
{
  const res = makeRes();
  await app.routes.get('GET /i/:token')({ params: { token } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'private, no-store');
  assert.equal(res.headers['x-robots-tag'], 'noindex, nofollow');
  assert.match(res.headers['content-security-policy'], /script-src 'self' 'nonce-nonce-123'/);
  assert.ok(res.body.includes('INV-1'));
  assert.ok(res.body.includes('Owner &lt;x&gt;'));
  assert.ok(res.body.includes('Work &lt;b&gt;'));
  assert.ok(res.body.includes('USD 50.00'));
  assert.ok(res.body.includes('USD 55.00'));
  assert.ok(res.body.includes('<script nonce="nonce-123">'));
  assert.ok(!res.body.includes('Work <b>'));
}

// Valid proposal renders escaped sections and private no-store headers.
{
  const res = makeRes();
  await app.routes.get('GET /pr/:token')({ params: { token } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'private, no-store');
  assert.equal(res.headers['x-robots-tag'], 'noindex, nofollow');
  assert.match(res.headers['content-security-policy'], /script-src 'self' 'nonce-nonce-123'/);
  assert.ok(res.body.includes('Website &lt;build&gt;'));
  assert.ok(res.body.includes('Design<br>Build'));
  assert.ok(res.body.includes('$100'));
  assert.ok(res.body.includes('<script nonce="nonce-123">'));
  assert.ok(!res.body.includes('Website <build>'));
}

console.log('public token pages route checks passed');
