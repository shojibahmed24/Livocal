import assert from 'node:assert/strict';
import {
  ANDROID_CERT_SHA256,
  registerPublicSiteRoutes,
} from '../routes/public_site.js';

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    sentFile: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    send(body) {
      this.body = body;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    type(value) {
      this.contentType = value;
      return this;
    },
    sendFile(file) {
      this.sentFile = file;
      return this;
    },
    redirect(code, location) {
      this.redirected = [code, location];
      return this;
    },
  };
}

function makeApp() {
  const routes = new Map();
  const uses = [];
  return {
    routes,
    uses,
    get(path, ...handlers) {
      const key = Array.isArray(path) ? path.join(',') : path;
      routes.set(`GET ${key}`, handlers[handlers.length - 1]);
    },
    use(...args) {
      uses.push(args);
    },
  };
}

const renders = [];
const app = makeApp();
registerPublicSiteRoutes(app, {
  publicOrigin: () => 'https://livocal.app',
  renderLanding: (options) => {
    renders.push(['landing', options]);
    return 'landing';
  },
  getBillingPacks: async () => ({ starter_60: { baseMinutes: 60 } }),
  renderPricingPage: (options) => {
    renders.push(['pricing', options]);
    return 'pricing';
  },
  renderPrivacyPage: (options) => {
    renders.push(['privacy', options]);
    return 'privacy';
  },
  renderTermsPage: (options) => {
    renders.push(['terms', options]);
    return 'terms';
  },
  renderDeleteAccountPage: (options) => {
    renders.push(['delete', options]);
    return 'delete';
  },
  renderAppHub: (options) => {
    renders.push(['app', options]);
    return 'app-hub';
  },
  firestoreDb: { name: 'db' },
  profilePageLimiter: (req, res, next) => next(),
  loadHostBySlug: async (db, slug) => {
    assert.equal(db.name, 'db');
    if (slug !== 'alice') return null;
    return {
      uid: 'u1',
      slug: 'alice',
      profile: {
        displayName: 'Alice',
        headline: 'Designer',
        avatarUrl: 'avatar.jpg',
      },
    };
  },
  PUBLIC_ASSET_VERSION: 'v1',
});

assert.equal(ANDROID_CERT_SHA256.length > 0, true);
assert.ok(app.routes.has('GET /api'));
assert.ok(app.routes.has('GET /'));
assert.ok(app.routes.has('GET /bn'));
assert.ok(app.routes.has('GET /pricing,/plans'));
assert.ok(app.routes.has('GET /privacy-policy,/privacy'));
assert.ok(app.routes.has('GET /delete-account'));
assert.ok(app.routes.has('GET /manifest.webmanifest'));
assert.ok(app.routes.has('GET /sw.js'));
assert.ok(app.routes.has('GET /sitemap.xml'));
assert.ok(app.routes.has('GET /app/:slug'));
assert.ok(app.routes.has('GET /.well-known/apple-app-site-association,/apple-app-site-association'));
assert.ok(app.routes.has('GET /.well-known/assetlinks.json'));
assert.ok(app.routes.has('GET /terms-of-service,/terms'));
assert.equal(app.uses.length, 2);

{
  const res = makeRes();
  app.routes.get('GET /api')({}, res);
  assert.deepEqual(res.body, {
    service: 'Livocal Live Relay Gateway',
    version: '1.0.0',
    status: 'online',
    privacyPolicy: '/privacy-policy',
  });
}

{
  const res = makeRes();
  app.routes.get('GET /')({ headers: {}, query: {} }, Object.assign(res, { locals: { cspNonce: 'n1' } }));
  assert.equal(res.body, 'landing');
  const last = renders[renders.length - 1];
  assert.equal(last[0], 'landing');
  assert.equal(last[1].lang, 'en');
  assert.equal(last[1].nonce, 'n1');

  const resBn = makeRes();
  app.routes.get('GET /bn')(
    { headers: {}, query: {} },
    Object.assign(resBn, { locals: { cspNonce: 'n2' } })
  );
  assert.equal(resBn.body, 'landing');
  assert.equal(renders[renders.length - 1][1].lang, 'bn');
}

{
  const res = makeRes();
  await app.routes.get('GET /pricing,/plans')({ headers: {} }, res);
  assert.equal(res.body, 'pricing');
  assert.equal(res.headers['Cache-Control'], 'no-cache');
  assert.match(res.headers['Content-Security-Policy'], /default-src 'self'/);
  const pricing = renders.find((row) => row[0] === 'pricing');
  assert.equal(pricing[1].assetVersion, 'v1');
  assert.deepEqual(pricing[1].packs, { starter_60: { baseMinutes: 60 } });
}

{
  const res = makeRes();
  app.routes.get('GET /privacy-policy,/privacy')({ headers: {} }, res);
  assert.equal(res.body, 'privacy');
  assert.equal(res.headers['Cache-Control'], 'public, max-age=300');
  assert.match(renders[renders.length - 1][1].origin, /^https:\/\/livocal\.app$/);
  const terms = makeRes();
  app.routes.get('GET /terms-of-service,/terms')({ headers: {} }, terms);
  assert.equal(terms.body, 'terms');
}

{
  const res = makeRes();
  app.routes.get('GET /manifest.webmanifest')({ query: { slug: 'alice' } }, res);
  const manifest = JSON.parse(res.body);
  assert.equal(manifest.start_url, '/app/alice');
  assert.match(manifest.icons[0].src, /^\/static\/icon-192\.png\?v=/);
  const swRes = makeRes();
  app.routes.get('GET /sw.js')({}, swRes);
  assert.match(swRes.sentFile, /public[\\/]pwa[\\/]sw\.js$/);
  assert.equal(swRes.contentType, 'application/javascript');
}

{
  const res = makeRes();
  await app.routes.get('GET /app/:slug')(
    { params: { slug: 'alice' } },
    res
  );
  assert.equal(res.body, 'app-hub');
  const hub = renders.find((row) => row[0] === 'app');
  assert.deepEqual(hub[1], {
    slug: 'alice',
    displayName: 'Alice',
    headline: 'Designer',
    avatarUrl: 'avatar.jpg',
  });
  assert.match(res.headers['Content-Security-Policy'], /default-src 'self'/);

  const missing = makeRes();
  await app.routes.get('GET /app/:slug')(
    { params: { slug: 'missing' } },
    missing
  );
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.body, 'Not found');
}

{
  const apple = makeRes();
  app.routes.get('GET /.well-known/apple-app-site-association,/apple-app-site-association')(
    {},
    apple
  );
  assert.equal(
    apple.body.applinks.details[0].appIDs[0],
    'Y67TM5W75J.com.livocal.app'
  );
  assert.deepEqual(
    apple.body.applinks.details[0].components.map((row) => row['/']),
    ['/u/*', '/add/*']
  );

  const links = makeRes();
  app.routes.get('GET /.well-known/assetlinks.json')({}, links);
  assert.ok(Array.isArray(links.body));
  assert.equal(links.body[0].target.package_name, 'com.livocal.app');
  assert.ok(links.body[0].target.sha256_cert_fingerprints.length > 0);
}

console.log('public site route checks passed');
