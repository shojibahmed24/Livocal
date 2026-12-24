/** Buyer web portal pages and mutations. */

import { FieldValue } from 'firebase-admin/firestore';
import {
  BUYER_PENDING_COOKIE,
  buyerCsrfToken,
  clearBuyerSessionCookie,
  clearPendingLoginCookie,
  createBuyerSession,
  createPendingLogin,
  readCookie as readBuyerCookie,
  readPendingLogin,
  setBuyerSessionCookie,
  setPendingLoginCookie,
  verifyCsrf as verifyBuyerCsrf,
} from '../services/buyer/session.js';
import {
  ensureBuyerProfile,
  normalizeBuyerPhone,
  resolveBuyer,
} from '../services/buyer/identity.js';
import { buyerLang, buyerT } from '../services/buyer/i18n.js';
import { validateReschedule } from '../services/buyer/reschedule.js';
import {
  safeTimeZone,
  zonedWallTimeToUtc,
} from '../services/buyer/timezone.js';
import { buyerRescheduleErrorKey } from '../services/buyer/formatting.js';
import {
  listBuyerNotifications,
  markBuyerNotificationsRead,
} from '../services/buyer/notifications.js';
import { listBuyerCalls } from '../services/buyer/calls.js';
import { isEmail } from '../services/email/index.js';
import { sendOtp, verifyOtp } from '../services/otp/index.js';
import { safeBuyerNext } from '../services/http/safe_redirect.js';
import {
  renderBookingDetail,
  renderBookings,
  renderBuyerProfile,
  renderCalls,
  renderDashboard,
  renderFreelancers,
  renderNotifications,
  renderReceipts,
  renderSaved,
  renderSupport,
  renderSupportThread,
} from '../pages/buyer_pages.js';

export function registerBuyerRoutes(
  app,
  {
    buyerPortalEnabled,
    firestoreDb,
    authService,
    messagingService,
    sendBuyerLoginPage,
    buyerPortalAvailable,
    requireBuyerPage,
    buyerLoginSendLimiter,
    buyerLoginVerifyLimiter,
    buyerWriteLimiter,
    buyerSupportLimiter,
    buyerRescheduleLimiter,
    hydrateBookings,
    listBuyerBookings,
    claimBuyerBookings,
    listSavedFreelancers,
    listBuyerReceipts,
    listSupportThreads,
    supportThreadMessages,
    sendPushToUser,
  } = {}
) {
  app.get('/buyer/login', (req, res) => {
    if (!buyerPortalEnabled) return res.status(404).send('Not found');
    const pending = readPendingLogin(readBuyerCookie(req, BUYER_PENDING_COOKIE));
    const next = safeBuyerNext(req.query.next || pending?.next || '');
    if (pending) {
      return sendBuyerLoginPage(req, res, {
        step: 'code',
        phone: pending.phone,
        next,
      });
    }
    return sendBuyerLoginPage(req, res, { step: 'phone', next });
  });

  app.post('/buyer/login/send', buyerLoginSendLimiter, async (req, res) => {
    if (!buyerPortalAvailable(res)) return;
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return sendBuyerLoginPage(req, res, {
        status: 400,
        error: 'Session expired. Reload and try again.',
        next: safeBuyerNext(req.body?.next),
      });
    }
    const phone = normalizeBuyerPhone(req.body?.phone);
    const next = safeBuyerNext(req.body?.next);
    if (!phone) {
      return sendBuyerLoginPage(req, res, {
        status: 400,
        error: 'Enter a valid phone number with the country code.',
        next,
      });
    }
    try {
      await sendOtp({ firestore: firestoreDb, phone });
      setPendingLoginCookie(
        req,
        res,
        createPendingLogin(phone, next)
      );
      return res.redirect(303, '/buyer/login');
    } catch (err) {
      return sendBuyerLoginPage(req, res, {
        status: err.status || 500,
        error: err.message || 'Could not send the code. Try again.',
        phone,
        next,
      });
    }
  });

  app.post('/buyer/login/verify', buyerLoginVerifyLimiter, async (req, res) => {
    if (!buyerPortalAvailable(res)) return;
    if (!authService) return res.status(503).send('unavailable');
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return sendBuyerLoginPage(req, res, {
        status: 400,
        error: 'Session expired. Reload and try again.',
        step: 'code',
        next: safeBuyerNext(req.body?.next),
      });
    }
    const pending = readPendingLogin(
      readBuyerCookie(req, BUYER_PENDING_COOKIE)
    );
    if (!pending) {
      return res.redirect(303, '/buyer/login');
    }
    const code = String(req.body?.code || '').trim();
    try {
      const verified = await verifyOtp({
        firestore: firestoreDb,
        auth: authService,
        phone: pending.phone,
        code,
      });
      const profile = await ensureBuyerProfile(firestoreDb, {
        uid: verified.uid,
        phone: pending.phone,
        timezone: String(req.body?.timezone || ''),
        language: String(req.body?.language || ''),
      });
      setBuyerSessionCookie(
        req,
        res,
        createBuyerSession(
          verified.uid,
          profile?.sessionVersion || 1
        )
      );
      clearPendingLoginCookie(req, res);
      const next = safeBuyerNext(req.body?.next || pending.next);
      if (profile && !profile.displayName) {
        return res.redirect(303, '/buyer/profile');
      }
      return res.redirect(303, next);
    } catch (err) {
      return sendBuyerLoginPage(req, res, {
        status: err.status || 400,
        step: 'code',
        phone: pending.phone,
        next: safeBuyerNext(req.body?.next || pending.next),
        error: err.message || 'Invalid or expired code.',
      });
    }
  });

  app.post('/buyer/logout', async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    try {
      if (firestoreDb) {
        const resolved = await resolveBuyer(req, firestoreDb);
        if (resolved?.uid) {
          const currentVersion = Number(
            resolved.profile?.sessionVersion || 1
          );
          await firestoreDb
            .collection('buyers')
            .doc(resolved.uid)
            .set(
              { sessionVersion: currentVersion + 1 },
              { merge: true }
            );
        }
      }
    } catch (err) {
      console.warn('[Buyer] logout session revoke failed:', err.message);
    }
    clearBuyerSessionCookie(req, res);
    clearPendingLoginCookie(req, res);
    return res.redirect(303, '/buyer/login');
  });

  app.get('/buyer', requireBuyerPage, async (req, res) => {
    try {
      const buyer = req.buyerProfile;
      await claimBuyerBookings(buyer);
      const [bookings, saved, receipts] = await Promise.all([
        listBuyerBookings(buyer.uid),
        listSavedFreelancers(buyer.uid),
        listBuyerReceipts(buyer.uid),
      ]);
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderDashboard({ buyer, csrf, bookings, saved, receipts, lang: req.buyerLang })
      );
    } catch (err) {
      console.error('[Buyer] dashboard error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/notifications', requireBuyerPage, async (req, res) => {
    try {
      const notifications = await listBuyerNotifications(
        firestoreDb,
        req.buyerProfile.uid
      );
      await markBuyerNotificationsRead(firestoreDb, req.buyerProfile.uid);
      req.buyerProfile.unreadNotifications = 0;
      notifications.forEach((n) => {
        n.read = true;
      });
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderNotifications({
          buyer: req.buyerProfile,
          csrf,
          notifications,
          lang: req.buyerLang,
        })
      );
    } catch (err) {
      console.error('[Buyer] notifications error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/freelancers', requireBuyerPage, async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const snap = await firestoreDb
        .collection('profiles')
        .where('published', '==', true)
        .limit(60)
        .get();
      let profiles = snap.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() || {}),
      }));
      if (q) {
        profiles = profiles.filter((p) => {
          const haystack = [
            p.displayName,
            p.headline,
            p.bio,
            ...(Array.isArray(p.skills) ? p.skills : []),
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        });
      }
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderFreelancers({
          buyer: req.buyerProfile,
          csrf,
          profiles,
          q: req.query.q || '',
          lang: req.buyerLang,
        })
      );
    } catch (err) {
      console.error('[Buyer] freelancers error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/saved', requireBuyerPage, async (req, res) => {
    try {
      const saved = await listSavedFreelancers(req.buyerProfile.uid);
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderSaved({ buyer: req.buyerProfile, csrf, saved, lang: req.buyerLang })
      );
    } catch (err) {
      console.error('[Buyer] saved error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.post('/buyer/saved', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    const hostUid = String(req.body?.hostUid || '').trim();
    const slug = String(req.body?.slug || '').trim();
    const action = String(req.body?.action || 'save');
    const redirect = safeBuyerNext(req.body?.redirect || '/buyer/saved');
    if (!hostUid) return res.redirect(303, redirect);
    try {
      const ref = firestoreDb
        .collection('buyers')
        .doc(req.buyerProfile.uid)
        .collection('saved_freelancers')
        .doc(hostUid);
      if (action === 'remove') {
        await ref.delete();
      } else {
        const snap = await firestoreDb.collection('profiles').doc(hostUid).get();
        if (!snap.exists) return res.status(404).send('Not found');
        const p = snap.data() || {};
        if (p.published !== true) return res.status(404).send('Not found');
        await ref.set({
          hostUid,
          slug: p.slug || slug,
          displayName: p.displayName || '',
          headline: p.headline || '',
          avatarUrl: p.avatarUrl || '',
          savedAt: new Date().toISOString(),
        });
      }
      return res.redirect(303, redirect);
    } catch (err) {
      console.error('[Buyer] saved action error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/bookings', requireBuyerPage, async (req, res) => {
    try {
      await claimBuyerBookings(req.buyerProfile);
      const bookings = await listBuyerBookings(req.buyerProfile.uid);
      const csrf = buyerCsrfToken(req, res);
      const message =
        String(req.query.claimed || '') === '1'
          ? 'Guest bookings matched to your phone were claimed.'
          : '';
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderBookings({ buyer: req.buyerProfile, csrf, bookings, message, lang: req.buyerLang })
      );
    } catch (err) {
      console.error('[Buyer] bookings error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.post('/buyer/bookings/claim', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    try {
      await claimBuyerBookings(req.buyerProfile);
      return res.redirect(303, '/buyer/bookings?claimed=1');
    } catch (err) {
      console.error('[Buyer] claim error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/bookings/:id', requireBuyerPage, async (req, res) => {
    try {
      const snap = await firestoreDb
        .collection('bookings')
        .doc(String(req.params.id))
        .get();
      if (!snap.exists) return res.status(404).send('Not found');
      const booking = { id: snap.id, ...(snap.data() || {}) };
      if (booking.buyerUid !== req.buyerProfile.uid) {
        return res.status(404).send('Not found');
      }
      const [hydrated] = await hydrateBookings([booking]);
      const csrf = buyerCsrfToken(req, res);
      const errorKey = String(req.query.error || '');
      const message =
        String(req.query.rescheduled || '') === '1'
          ? buyerT(req.buyerLang, 'rescheduleRequestSent')
          : String(req.query.reschedule_cancelled || '') === '1'
            ? buyerT(req.buyerLang, 'rescheduleRequestCancelled')
            : errorKey
              ? buyerT(req.buyerLang, errorKey)
              : '';
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderBookingDetail({
          buyer: req.buyerProfile,
          csrf,
          booking: hydrated,
          message,
          lang: req.buyerLang,
        })
      );
    } catch (err) {
      console.error('[Buyer] booking detail error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.post('/buyer/bookings/:id/cancel', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    try {
      const ref = firestoreDb.collection('bookings').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).send('Not found');
      const booking = snap.data() || {};
      if (booking.buyerUid !== req.buyerProfile.uid) {
        return res.status(404).send('Not found');
      }
      if (booking.status !== 'cancelled') {
        const nowIso = new Date().toISOString();
        await ref.set(
          {
            status: 'cancelled',
            cancelledBy: 'buyer',
            cancelledAt: nowIso,
            rescheduleStatus: 'withdrawn',
            rescheduleResolvedAt: nowIso,
            rescheduleResolvedBy: 'buyer',
            requestedStartAt: FieldValue.delete(),
            requestedEndAt: FieldValue.delete(),
            rescheduleNote: FieldValue.delete(),
            updatedAt: nowIso,
          },
          { merge: true }
        );

        // A cancelled booking frees a slot, so tell the host even when the app
        // is backgrounded instead of waiting for the next inbox refresh.
        try {
          if (messagingService && booking.hostUid) {
            await sendPushToUser(booking.hostUid, {
              notification: {
                title: 'Booking cancelled',
                body: `${booking.buyerName || 'A buyer'} cancelled the booking.`,
              },
              data: {
                type: 'BOOKING_CANCELLED',
                bookingId: String(req.params.id),
              },
              android: { priority: 'high' },
            });
          }
        } catch (pushErr) {
          console.warn('[Buyer] cancel push failed:', pushErr.message);
        }
      }
      return res.redirect(303, `/buyer/bookings/${encodeURIComponent(req.params.id)}`);
    } catch (err) {
      console.error('[Buyer] cancel error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.post(
    '/buyer/bookings/:id/reschedule',
    requireBuyerPage,
    buyerRescheduleLimiter,
    async (req, res) => {
      if (!verifyBuyerCsrf(req, req.body?.csrf)) {
        return res.status(400).send('Session expired');
      }
      try {
        const ref = firestoreDb
          .collection('bookings')
          .doc(String(req.params.id));
        const timezone = safeTimeZone(req.buyerProfile.timezone);
        const start = zonedWallTimeToUtc(
          req.body?.newDate,
          req.body?.newTime,
          timezone
        );
        const nowIso = new Date().toISOString();
        let outcome = { status: 'not_found' };

        // Re-read booking and host conflicts inside one transaction so a
        // reschedule request cannot race another request/booking into the slot.
        await firestoreDb.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) {
            outcome = { status: 'not_found' };
            return;
          }
          const booking = { id: snap.id, ...(snap.data() || {}) };
          if (booking.buyerUid !== req.buyerProfile.uid) {
            outcome = { status: 'not_found' };
            return;
          }
          const originalStart =
            booking.startAt?.toMillis?.() ?? new Date(booking.startAt).getTime();
          const originalEnd =
            booking.endAt?.toMillis?.() ?? new Date(booking.endAt).getTime();
          const duration =
            Math.max(0, originalEnd - originalStart) || 60 * 60 * 1000;
          const end = start ? new Date(start.getTime() + duration) : null;

          let conflicts = [];
          if (booking.hostUid) {
            const conflictSnap = await tx.get(
              firestoreDb
                .collection('bookings')
                .where('hostUid', '==', booking.hostUid)
            );
            conflicts = conflictSnap.docs.map((doc) => ({
              id: doc.id,
              ...(doc.data() || {}),
            }));
          }

          const check = validateReschedule({
            booking,
            requestedStartAt: start,
            requestedEndAt: end,
            conflicts,
          });
          if (!check.ok) {
            outcome = { status: 'invalid', reason: check.reason };
            return;
          }

          tx.set(
            ref,
            {
              rescheduleStatus: 'pending',
              requestedStartAt: start.toISOString(),
              requestedEndAt: end.toISOString(),
              rescheduleNote: String(req.body?.note || '').trim().slice(0, 300),
              rescheduleRequestedAt: nowIso,
              rescheduleRequestedBy: 'buyer',
              updatedAt: nowIso,
            },
            { merge: true }
          );
          outcome = {
            status: 'ok',
            bookingId: booking.id,
            hostUid: booking.hostUid || '',
          };
        });

        if (outcome.status === 'not_found') return res.status(404).send('Not found');
        if (outcome.status === 'invalid') {
          return res.redirect(
            303,
            `/buyer/bookings/${encodeURIComponent(
              req.params.id
            )}?error=${buyerRescheduleErrorKey(outcome.reason)}`
          );
        }
        const bookingId = outcome.bookingId;
        const hostUid = outcome.hostUid;

        // Alert the host even when the app is backgrounded; the bookings screen
        // also live-refreshes through Firestore when it is open.
        try {
          if (messagingService && hostUid) {
            await sendPushToUser(hostUid, {
              notification: {
                title: 'New reschedule request',
                body: 'A buyer requested a new time for a booking.',
              },
              data: {
                type: 'RESCHEDULE_REQUEST',
                bookingId,
              },
              android: { priority: 'high' },
            });
          }
        } catch (pushErr) {
          console.warn('[Buyer] reschedule push failed:', pushErr.message);
        }

        return res.redirect(
          303,
          `/buyer/bookings/${encodeURIComponent(bookingId)}?rescheduled=1`
        );
      } catch (err) {
        console.error('[Buyer] reschedule error:', err.message);
        return res.status(500).send('error');
      }
    }
  );

  app.post(
    '/buyer/bookings/:id/reschedule/cancel',
    requireBuyerPage,
    buyerRescheduleLimiter,
    async (req, res) => {
      if (!verifyBuyerCsrf(req, req.body?.csrf)) {
        return res.status(400).send('Session expired');
      }
      try {
        const ref = firestoreDb
          .collection('bookings')
          .doc(String(req.params.id));
        const snap = await ref.get();
        if (!snap.exists) return res.status(404).send('Not found');
        const booking = snap.data() || {};
        if (booking.buyerUid !== req.buyerProfile.uid) {
          return res.status(404).send('Not found');
        }
        if (booking.rescheduleStatus === 'pending') {
          const nowIso = new Date().toISOString();
          await ref.set(
            {
              rescheduleStatus: 'withdrawn',
              rescheduleResolvedAt: nowIso,
              rescheduleResolvedBy: 'buyer',
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }
        return res.redirect(
          303,
          `/buyer/bookings/${encodeURIComponent(
            req.params.id
          )}?reschedule_cancelled=1`
        );
      } catch (err) {
        console.error('[Buyer] reschedule cancel error:', err.message);
        return res.status(500).send('error');
      }
    }
  );

  app.get('/buyer/calls', requireBuyerPage, async (req, res) => {
    try {
      const calls = await listBuyerCalls(firestoreDb, req.buyerProfile.uid);
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderCalls({
          buyer: req.buyerProfile,
          csrf,
          calls,
          lang: req.buyerLang,
        })
      );
    } catch (err) {
      console.error('[Buyer] calls error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/receipts', requireBuyerPage, async (req, res) => {
    try {
      const receipts = await listBuyerReceipts(req.buyerProfile.uid);
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderReceipts({ buyer: req.buyerProfile, csrf, receipts, lang: req.buyerLang })
      );
    } catch (err) {
      console.error('[Buyer] receipts error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/support', requireBuyerPage, async (req, res) => {
    try {
      const threads = await listSupportThreads(req.buyerProfile.uid);
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderSupport({ buyer: req.buyerProfile, csrf, threads, lang: req.buyerLang })
      );
    } catch (err) {
      console.error('[Buyer] support error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.post('/buyer/support', requireBuyerPage, buyerSupportLimiter, async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    const subject = String(req.body?.subject || '').trim().slice(0, 120);
    const category = String(req.body?.category || 'other').trim().slice(0, 30);
    const message = String(req.body?.message || '').trim().slice(0, 4000);
    if (!subject || !message) {
      return res.status(400).send('Subject and message are required');
    }
    try {
      const threadRef = await firestoreDb.collection('support_threads').add({
        buyerUid: req.buyerProfile.uid,
        buyerName: req.buyerProfile.displayName || '',
        locale: req.buyerLang || 'en',
        subject,
        category,
        status: 'waiting_admin',
        createdAt: new Date().toISOString(),
        lastMessageAt: new Date().toISOString(),
      });
      await threadRef.collection('messages').add({
        senderUid: req.buyerProfile.uid,
        senderRole: 'buyer',
        body: message,
        createdAt: new Date().toISOString(),
      });
      return res.redirect(303, `/buyer/support/${threadRef.id}`);
    } catch (err) {
      console.error('[Buyer] support create error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/support/:id', requireBuyerPage, async (req, res) => {
    try {
      const ref = firestoreDb.collection('support_threads').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).send('Not found');
      const thread = { id: snap.id, ...(snap.data() || {}) };
      if (thread.buyerUid !== req.buyerProfile.uid) {
        return res.status(404).send('Not found');
      }
      const messages = await supportThreadMessages(thread.id);
      const csrf = buyerCsrfToken(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(
        renderSupportThread({
          buyer: req.buyerProfile,
          csrf,
          thread,
          messages,
          lang: req.buyerLang,
        })
      );
    } catch (err) {
      console.error('[Buyer] support thread error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.post('/buyer/support/:id/messages', requireBuyerPage, buyerSupportLimiter, async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    const body = String(req.body?.message || '').trim().slice(0, 4000);
    if (!body) return res.status(400).send('Message is required');
    try {
      const ref = firestoreDb.collection('support_threads').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).send('Not found');
      const thread = snap.data() || {};
      if (thread.buyerUid !== req.buyerProfile.uid) {
        return res.status(404).send('Not found');
      }
      await ref.collection('messages').add({
        senderUid: req.buyerProfile.uid,
        senderRole: 'buyer',
        body,
        createdAt: new Date().toISOString(),
      });
      await ref.set(
        {
          status: 'waiting_admin',
          lastMessageAt: new Date().toISOString(),
        },
        { merge: true }
      );
      return res.redirect(303, `/buyer/support/${encodeURIComponent(req.params.id)}`);
    } catch (err) {
      console.error('[Buyer] support reply error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/buyer/profile', requireBuyerPage, async (req, res) => {
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderBuyerProfile({ buyer: req.buyerProfile, csrf, lang: req.buyerLang })
    );
  });

  app.post('/buyer/profile', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    const displayName = String(req.body?.displayName || '').trim().slice(0, 80);
    const language = buyerLang(String(req.body?.language || 'bn'));
    const timezone = String(req.body?.timezone || '').trim().slice(0, 64);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
    if (!displayName) {
      return res.status(400).send('Display name is required');
    }
    if (/[<>]/.test(displayName)) {
      return res.status(400).send('Display name contains unsupported characters');
    }
    if (email && !isEmail(email)) {
      return res.status(400).send('Enter a valid email address');
    }
    try {
      await firestoreDb
        .collection('buyers')
        .doc(req.buyerProfile.uid)
        .set(
          {
            displayName,
            language,
            timezone: timezone || 'Asia/Dhaka',
            email,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      return res.redirect(303, '/buyer/profile');
    } catch (err) {
      console.error('[Buyer] profile update error:', err.message);
      return res.status(500).send('error');
    }
  });
}
