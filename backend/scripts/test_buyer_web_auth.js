import assert from 'node:assert/strict';
import { createBuyerWebAuth } from '../services/buyer/web_auth.js';

function makeRes() {
  return {
    headers: {},
    statusCode: 200,
    typeValue: null,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    type(type) {
      this.typeValue = type;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    redirect(...args) {
      this.redirectArgs = args;
      return this;
    },
  };
}

function makeHarness(overrides = {}) {
  const calls = {
    cookieSet: [],
    resolveBuyer: [],
    unread: [],
    next: 0,
    render: [],
  };
  const db = { name: 'buyer-db' };
  const deps = {
    buyerPortalEnabled: true,
    getFirestore: () => db,
    resolveBuyer: async (req, firestore) => {
      calls.resolveBuyer.push([req, firestore]);
      return { profile: req.profile };
    },
    countUnreadBuyerNotifications: async (firestore, uid) => {
      calls.unread.push([firestore, uid]);
      if (uid === 'bad-unread') throw new Error('unread failed');
      return 3;
    },
    buyerLang: (code) => (['en', 'bn'].includes(code) ? code : null),
    setBuyerLangCookie: (req, res, lang) => {
      calls.cookieSet.push(lang);
    },
    readBuyerCookie: (req, name) => req.cookies?.[name] || '',
    BUYER_LANG_COOKIE: 'livocal_buyer_lang',
    buyerCsrfToken: () => 'buyer-csrf',
    renderBuyerLogin: (options) => {
      calls.render.push(options);
      return 'buyer-login-page';
    },
    logger: { error() {} },
    ...overrides,
  };
  const auth = createBuyerWebAuth(deps);
  return { auth, calls, deps, db };
}

{
  const disabled = makeHarness({ buyerPortalEnabled: false });
  const res = makeRes();
  assert.equal(disabled.auth.buyerPortalAvailable(res), false);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body, 'Not found');

  const noDb = makeHarness({ getFirestore: () => null });
  const res2 = makeRes();
  assert.equal(noDb.auth.buyerPortalAvailable(res2), false);
  assert.equal(res2.statusCode, 503);
  assert.equal(res2.body, 'unavailable');

  const ok = makeHarness();
  assert.equal(ok.auth.buyerPortalAvailable(makeRes()), true);
}

{
  const { auth, calls } = makeHarness();
  const reqQuery = { query: { lang: 'BN' }, headers: {} };
  assert.equal(auth.resolveBuyerLanguage(reqQuery, makeRes(), { language: 'en' }), 'bn');
  assert.deepEqual(calls.cookieSet, ['bn']);

  const reqProfile = { query: {}, headers: {} };
  assert.equal(
    auth.resolveBuyerLanguage(reqProfile, makeRes(), { language: 'bn' }),
    'bn'
  );

  const reqCookie = {
    query: {},
    headers: {},
    cookies: { livocal_buyer_lang: 'bn' },
  };
  assert.equal(
    auth.resolveBuyerLanguage(reqCookie, makeRes(), { language: 'xx' }),
    'bn'
  );

  const reqAccept = {
    query: { lang: 'xx' },
    headers: { 'accept-language': 'fr-FR, bn-BD;q=0.9' },
  };
  assert.equal(auth.resolveBuyerLanguage(reqAccept, makeRes(), null), 'bn');

  const reqFallback = {
    query: {},
    headers: { 'accept-language': 'fr-FR, de-DE' },
  };
  assert.equal(auth.resolveBuyerLanguage(reqFallback, makeRes(), null), 'en');
}

{
  const { auth, calls, db } = makeHarness();
  assert.deepEqual(
    await auth.buyerPageProfile({ profile: { uid: 'u1' } }),
    { uid: 'u1' }
  );
  assert.equal(calls.resolveBuyer[0][1], db);
  assert.equal(await auth.buyerPageProfile({}), null);

  const unavailableRes = makeRes();
  let nextCalls = 0;
  await auth.requireBuyerPage(
    { headers: {} },
    unavailableRes,
    () => {
      nextCalls += 1;
    }
  );
  assert.equal(unavailableRes.statusCode, 200);
  const disabled = makeHarness({ buyerPortalEnabled: false });
  await disabled.auth.requireBuyerPage(
    { headers: {} },
    makeRes(),
    () => {
      nextCalls += 1;
    }
  );
  assert.equal(nextCalls, 0);

  const noProfileRes = makeRes();
  const noProfileReq = { originalUrl: '/buyer/bookings?tab=x' };
  await auth.requireBuyerPage(noProfileReq, noProfileRes, () => {
    nextCalls += 1;
  });
  assert.deepEqual(noProfileRes.redirectArgs, [
    '/buyer/login?next=%2Fbuyer%2Fbookings%3Ftab%3Dx',
  ]);
  assert.equal(nextCalls, 0);

  const okReq = {
    query: {},
    headers: { 'accept-language': 'fr' },
    profile: { uid: 'u1', language: 'bn' },
  };
  const okRes = makeRes();
  await auth.requireBuyerPage(okReq, okRes, () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 1);
  assert.equal(okReq.buyerProfile.uid, 'u1');
  assert.equal(okReq.buyerLang, 'bn');
  assert.equal(okReq.buyerProfile.unreadNotifications, 3);
  assert.deepEqual(calls.unread[0], [db, 'u1']);

  const badUnreadReq = {
    query: {},
    headers: {},
    profile: { uid: 'bad-unread', language: 'en' },
  };
  await auth.requireBuyerPage(badUnreadReq, makeRes(), () => {
    nextCalls += 1;
  });
  assert.equal(badUnreadReq.buyerProfile.unreadNotifications, 0);
  assert.equal(nextCalls, 2);

  const warnings = [];
  const failResolve = makeHarness({
    resolveBuyer: async () => {
      throw new Error('lookup failed');
    },
    logger: { error: (...args) => warnings.push(args) },
  });
  const errRes = makeRes();
  await failResolve.auth.requireBuyerPage(
    { headers: {}, profile: { uid: 'u1' } },
    errRes,
    () => {}
  );
  assert.equal(errRes.statusCode, 500);
  assert.equal(errRes.body, 'error');
  assert.equal(warnings[0][0], '[Buyer] page auth error:');
  assert.equal(warnings[0][1], 'lookup failed');
}

{
  const { auth, calls } = makeHarness();
  const res = makeRes();
  auth.sendBuyerLoginPage({ headers: {}, query: {} }, res);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.statusCode, 200);
  assert.equal(res.typeValue, 'html');
  assert.equal(res.body, 'buyer-login-page');
  assert.deepEqual(calls.render[0], {
    csrf: 'buyer-csrf',
    step: 'phone',
    phone: '',
    next: '',
    error: '',
    lang: 'en',
  });

  const customRes = makeRes();
  auth.sendBuyerLoginPage(
    { headers: {}, query: {} },
    customRes,
    {
      status: 400,
      step: 'code',
      phone: '+8801712345678',
      next: '/buyer',
      error: 'bad',
      lang: 'bn',
    }
  );
  assert.equal(customRes.statusCode, 400);
  assert.deepEqual(calls.render[1], {
    csrf: 'buyer-csrf',
    step: 'code',
    phone: '+8801712345678',
    next: '/buyer',
    error: 'bad',
    lang: 'bn',
  });
}

console.log('buyer web auth checks passed');
