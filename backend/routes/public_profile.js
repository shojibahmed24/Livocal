/** Public freelancer profile, CV, message link, add-contact and username routes. */

import { FieldValue } from 'firebase-admin/firestore';
import { requestClientIp } from '../services/http/client_ip.js';
import {
  computeBookingDays,
  loadHostBySlug,
  loadRecentReviews,
} from '../services/booking/public.js';
import { shouldCountProfileView } from '../services/profiles/view_throttle.js';
import { buyerCsrfToken } from '../services/buyer/session.js';
import { resolveBuyer } from '../services/buyer/identity.js';
import { setNonceCsp, setPublicCsp } from '../services/http/csp.js';
import { renderCvPage, renderProfilePage } from '../pages/profile_page.js';
import { renderMessageLinkPage } from '../pages/message_link_page.js';
import { renderAddContactPage } from '../pages/add_contact_page.js';

export function registerPublicProfileRoutes(
  app,
  {
    firestoreDb,
    profilePageLimiter,
    authenticateRequest,
    publicOrigin,
    PUBLIC_ASSET_VERSION,
  } = {}
) {
app.get('/api/public/profile/:slug', async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(slug)) return res.status(404).json({ error: 'not_found' });
  try {
    const claim = await firestoreDb.collection('profiles_slug').doc(slug).get();
    const uid = claim.exists ? (claim.data()?.uid || '') : '';
    if (!uid) return res.status(404).json({ error: 'not_found' });
    const snap = await firestoreDb.collection('profiles').doc(uid).get();
    if (!snap.exists) return res.status(404).json({ error: 'not_found' });
    const p = snap.data() || {};
    if (p.published !== true) return res.status(404).json({ error: 'not_found' });
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.json({
      slug,
      displayName: p.displayName || '',
      headline: p.headline || '',
      bio: p.bio || '',
      skills: Array.isArray(p.skills) ? p.skills : [],
      languages: Array.isArray(p.languages) ? p.languages : [],
      rate: p.rate || null,
      availability: p.availability || '',
      portfolio: Array.isArray(p.portfolio) ? p.portfolio : [],
      services: Array.isArray(p.services) ? p.services : [],
      caseStudies: Array.isArray(p.caseStudies) ? p.caseStudies : [],
      experience: Array.isArray(p.experience) ? p.experience : [],
      education: Array.isArray(p.education) ? p.education : [],
      certifications: Array.isArray(p.certifications) ? p.certifications : [],
      faq: Array.isArray(p.faq) ? p.faq : [],
      accentColor: p.accentColor || 'emerald',
      sectionOrder: Array.isArray(p.sectionOrder) ? p.sectionOrder : [],
      avatarUrl: p.avatarUrl || '',
      coverUrl: p.coverUrl || '',
      responseTime: p.responseTime || '',
      githubUrl: p.githubUrl || '',
      linkedinUrl: p.linkedinUrl || '',
      websiteUrl: p.websiteUrl || '',
      cvUrl: p.cvUrl || '',
      projectsDone: Number(p.projectsDone || 0),
      yearsExperience: Number(p.yearsExperience || 0),
      clientsCount: Number(p.clientsCount || 0),
      ratingAvg: Number(p.ratingAvg || 0),
      ratingCount: Number(p.ratingCount || 0),
      verified: p.verified === true && p.published === true,
    });
  } catch (err) {
    console.error('[PublicProfile] error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.get('/cv/:slug', profilePageLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(firestoreDb, req.params.slug);
    if (!host) return res.status(404).send('Not found');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60');
    setPublicCsp(res);
    return res.send(
      renderCvPage({
        profile: host.profile,
        username: host.slug,
        origin: publicOrigin(req),
      })
    );
  } catch (err) {
    console.error('[CV] page error:', err.message);
    return res.status(500).send('error');
  }
});
app.get('/api/public/uid/:slug', authenticateRequest, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const host = await loadHostBySlug(firestoreDb, req.params.slug);
    if (!host) return res.status(404).json({ error: 'not_found' });
    return res.json({
      uid: host.uid,
      displayName: host.profile.displayName || '',
      avatarUrl: host.profile.avatarUrl || '',
    });
  } catch (err) {
    console.error('[PublicUid] error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.get('/m/:slug', async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  setNonceCsp(res);
  const nonce = res.locals.cspNonce || '';
  try {
    const host = await loadHostBySlug(firestoreDb, req.params.slug);
    if (!host) return res.status(404).send('Not found');
    const esc = (value) =>
      String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const name = esc(host.profile.displayName || 'this freelancer');
    const slug = esc(host.slug);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(renderMessageLinkPage({ name, slug, esc, nonce }));
  } catch (err) {
    console.error('[Message] page error:', err.message);
    return res.status(500).send('error');
  }
});
// ── Browser guest rooms (F7.1, voice only) ─────────────────────────────────
// Dedicated secret only. Never reuse ADMIN_SECRET, and never ship a known
// default: an ephemeral secret is safer (links expire on restart) than a

app.get('/add/:contact', (req, res) => {
  const digits = String(req.params.contact || '').replace(/\D/g, '');
  if (!/^[0-9]{6,15}$/.test(digits)) return res.status(404).send('Not found');
  setPublicCsp(res);
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderAddContactPage({ digits }));
});

app.get('/p/:slug', (req, res) => {
  const slug = String(req.params.slug || '').trim();
  return res.redirect(301, `/u/${encodeURIComponent(slug)}`);
});
app.get('/u/:slug', profilePageLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(slug)) return res.status(404).send('Not found');
  try {
    const claim = await firestoreDb.collection('profiles_slug').doc(slug).get();
    const uid = claim.exists ? (claim.data()?.uid || '') : '';
    if (!uid) return res.status(404).send('Not found');
    const snap = await firestoreDb.collection('profiles').doc(uid).get();
    if (!snap.exists) return res.status(404).send('Not found');
    const profile = snap.data() || {};
    if (profile.published !== true) return res.status(404).send('Not found');
    const canonical = String(profile.slug || profile.username || slug);
    if (canonical && canonical !== slug) {
      return res.redirect(301, '/u/' + encodeURIComponent(canonical));
    }

    // Anonymous, throttled page-view counter (no cookies).
    try {
      const ip = requestClientIp(req);
      if (shouldCountProfileView(ip)) {
        await firestoreDb
          .collection('profiles')
          .doc(uid)
          .set({ viewCount: FieldValue.increment(1) }, { merge: true });
      }
    } catch (viewErr) {
      // Analytics must never break the page.
    }
    const [days, reviews] = await Promise.all([
      computeBookingDays(firestoreDb, uid).catch(() => []),
      loadRecentReviews(firestoreDb, uid).catch(() => []),
    ]);

    let buyerProfile = null;
    let buyerCsrf = '';
    try {
      const resolved = await resolveBuyer(req, firestoreDb);
      if (resolved?.profile) {
        buyerProfile = resolved.profile;
        buyerCsrf = buyerCsrfToken(req, res);
      }
    } catch (_) {}

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      buyerProfile ? 'private, no-store' : 'public, max-age=60'
    );
    setNonceCsp(res);
    return res.send(
      renderProfilePage({
        profile,
        username: slug,
        days,
        reviews,
        origin: publicOrigin(req),
        hostUid: uid,
        buyer: buyerProfile,
        csrf: buyerCsrf,
        assetVersion: PUBLIC_ASSET_VERSION,
        nonce: res.locals.cspNonce,
      })
    );
  } catch (err) {
    console.error('[Profile] page error:', err.message);
    return res.status(500).send('error');
  }
});
}
