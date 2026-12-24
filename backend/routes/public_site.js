/** Public landing, pricing, legal, PWA and app-links site routes. */

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  LANDING_LANGS,
  createLandingHelpers,
} from '../services/site/landing.js';
import { setPublicCsp, setNonceCsp } from '../services/http/csp.js';

// Public assets live under backend/public; mirror server __dirname semantics.
const __dirname = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ANDROID_CERT_SHA256 = [
  process.env.ANDROID_CERT_SHA256 || '',
  // Debug builds from this repo are signed with the local debug keystore.
  // Add the Play App Signing SHA-256 in ANDROID_CERT_SHA256 before release.
  process.env.ANDROID_DEBUG_CERT_SHA256 ||
    '13:D8:8D:D7:CE:5D:72:A6:07:99:AF:E0:2F:FF:73:01:92:00:3D:04:4F:AD:90:18:B1:13:1D:5D:AD:F0:31:18',
]
  .flatMap((value) => String(value).split(','))
  .map((value) => value.trim())
  .filter(Boolean);

export function registerPublicSiteRoutes(
  app,
  {
    publicOrigin,
    renderLanding,
    getBillingPacks,
    renderPricingPage,
    renderPrivacyPage,
    renderTermsPage,
    renderDeleteAccountPage,
    renderAppHub,
    firestoreDb,
    profilePageLimiter,
    loadHostBySlug,
    PUBLIC_ASSET_VERSION,
  } = {}
) {
// Legacy service descriptor, now on /api (the root is the landing page).
app.get('/api', (req, res) => {
  res.json({
    service: 'Livocal Live Relay Gateway',
    version: '1.0.0',
    status: 'online',
    privacyPolicy: '/privacy-policy',
  });
});

// ── Marketing landing page ─────────────────────────────────────────────────
const { renderLandingFor, pickLandingLang } = createLandingHelpers({
  publicOrigin,
  renderLanding,
});

app.get('/', (req, res) => {
  const lang = pickLandingLang(req);
  if (lang !== 'en') {
    return res.redirect(302, `/${lang}`);
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('Vary', 'Accept-Language');
  setNonceCsp(res);
  return res.send(renderLandingFor(req, 'en', res.locals.cspNonce));
});

for (const code of LANDING_LANGS) {
  app.get(`/${code}`, (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    setNonceCsp(res);
    return res.send(renderLandingFor(req, code, res.locals.cspNonce));
  });
}

// Public pricing page: subscription tiers plus the official minute packs.
app.get(['/pricing', '/plans'], async (req, res) => {
  const packs = await getBillingPacks();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Admin price changes should be visible on the next reload, not after a
  // 5-minute browser cache window.
  res.setHeader('Cache-Control', 'no-cache');
  setPublicCsp(res);
  return res.send(
    renderPricingPage({
      origin: publicOrigin(req),
      assetVersion: PUBLIC_ASSET_VERSION,
      packs,
    })
  );
});

// Hosted Public Privacy Policy Page for Google Play & App Store Compliance
app.get(['/privacy-policy', '/privacy'], (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  setPublicCsp(res);
  res.send(
    renderPrivacyPage({
      origin: publicOrigin(req),
      assetVersion: PUBLIC_ASSET_VERSION,
    })
  );
});

app.get('/delete-account', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  setPublicCsp(res);
  return res.send(
    renderDeleteAccountPage({
      origin: publicOrigin(req),
      supportEmail: process.env.SUPPORT_EMAIL || 'support@livocal.app',
      assetVersion: PUBLIC_ASSET_VERSION,
    })
  );
});

// ── Installable web hub (no app install) ───────────────────────────────────
app.use(
  '/static',
  express.static(path.join(__dirname, 'public', 'pwa'), { maxAge: '7d' })
);

// Landing page assets (CSS, JS, logo, fonts)
app.use(
  '/site',
  express.static(path.join(__dirname, 'public', 'site'), {
    maxAge: '7d',
    etag: true,
  })
);

app.get('/manifest.webmanifest', (req, res) => {
  const slug = String(req.query.slug || '').replace(/[^a-z0-9_-]/gi, '');
  const start = slug ? `/app/${slug}` : '/';
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.send(
    JSON.stringify({
      name: 'Livocal',
      short_name: 'Livocal',
      description: 'Live voice translation, secure messaging and calling',
      start_url: start,
      scope: '/',
      display: 'standalone',
      background_color: '#04070d',
      theme_color: '#04070d',
      icons: [
        {
          src: `/static/icon-192.png?v=${(
            process.env.RENDER_GIT_COMMIT || 'dev'
          ).slice(0, 8)}`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/static/icon-512.png?v=${(
            process.env.RENDER_GIT_COMMIT || 'dev'
          ).slice(0, 8)}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable',
        },
      ],
    })
  );
});

app.get('/sw.js', (req, res) => {
  res.type('application/javascript');
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(path.join(__dirname, 'public', 'pwa', 'sw.js'));
});


app.get('/favicon.ico', (req, res) => res.redirect(301, '/static/icon-192.png'));

app.get('/robots.txt', (req, res) => {
  const origin = publicOrigin(req);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /join/',
      'Disallow: /buyer/',
      'Disallow: /room/',
      'Disallow: /i/',
      'Disallow: /pr/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      '',
    ].join('\n')
  );
});

app.get('/sitemap.xml', async (req, res) => {
  const origin = publicOrigin(req);
  const urls = [
    '/',
    '/bn',
    '/hi',
    '/ar',
    '/es',
    '/fr',
    '/de',
    '/privacy-policy',
    '/terms-of-service',
    '/delete-account',
    '/pricing',
  ];
  try {
    if (firestoreDb) {
      const snapshot = await firestoreDb
        .collection('profiles')
        .where('published', '==', true)
        .limit(500)
        .get();
      snapshot.forEach((doc) => {
        const data = doc.data() || {};
        const slug = String(data.slug || data.username || '').toLowerCase();
        if (/^[a-z0-9-]{3,32}$/.test(slug)) {
          urls.push(`/u/${slug}`, `/book/${slug}`, `/cv/${slug}`, `/app/${slug}`);
        }
      });
    }
  } catch (err) {
    console.warn('[Sitemap] profile list failed:', err.message);
  }
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join('\n') +
    '\n</urlset>\n';
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/xml').send(body);
});

// Verified Android App Links: https://livocal.app/u/<name> opens the app.
const IOS_ASSOCIATED_TEAM_ID =
  process.env.IOS_TEAM_ID?.trim() || 'Y67TM5W75J';
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID?.trim() || 'com.livocal.app';

app.get(['/.well-known/apple-app-site-association', '/apple-app-site-association'], (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.json({
    applinks: {
      details: [
        {
          appIDs: [`${IOS_ASSOCIATED_TEAM_ID}.${IOS_BUNDLE_ID}`],
          components: [
            { '/': '/u/*', comment: 'Public profile deep link' },
            { '/': '/add/*', comment: 'Add contact deep link' },
          ],
        },
      ],
    },
  });
});

app.get('/.well-known/assetlinks.json', (req, res) => {
  if (!ANDROID_CERT_SHA256.length) {
    return res.status(404).json({ error: 'not_configured' });
  }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'com.livocal.app',
        sha256_cert_fingerprints: ANDROID_CERT_SHA256,
      },
    },
  ]);
});

app.get('/app/:slug', profilePageLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(firestoreDb, req.params.slug);
    if (!host) return res.status(404).send('Not found');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=120');
    setPublicCsp(res);
    return res.send(
      renderAppHub({
        slug: req.params.slug,
        displayName: host.profile.displayName,
        headline: host.profile.headline,
        avatarUrl: host.profile.avatarUrl,
      })
    );
  } catch (err) {
    console.error('[AppHub] error:', err.message);
    return res.status(500).send('error');
  }
});

app.get(['/terms-of-service', '/terms'], (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  setPublicCsp(res);
  res.send(renderTermsPage({ assetVersion: PUBLIC_ASSET_VERSION }));
});
}
