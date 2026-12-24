/** Public booking availability, shareable page, ICS, request and status routes. */

import {
  bookingWeekday,
  expandWindows,
  hostDateString,
  hostTimeZone,
} from '../services/booking/time.js';
import {
  computeBookingDays,
  loadHostBySlug,
} from '../services/booking/public.js';
import {
  hashPhone,
  normalizeBuyerPhone,
  resolveBuyer,
} from '../services/buyer/identity.js';
import { createBuyerNotification } from '../services/buyer/notifications.js';
import {
  bookingEmail,
  buyerContact,
  isEmail,
  publicUrl,
  sendEmailOnce,
} from '../services/email/index.js';
import { setNonceCsp } from '../services/http/csp.js';
import { renderBookingPage, bookingIcs } from '../pages/booking_page.js';

export function registerPublicBookingRoutes(
  app,
  {
    firestoreDb,
    messagingService,
    profilePageLimiter,
    authenticateRequest,
    pushLimiter,
    sendPushToUser,
    bookingLimiter,
  } = {}
) {
  app.get('/api/public/availability/:slug', async (req, res) => {
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
    try {
      const host = await loadHostBySlug(firestoreDb, req.params.slug);
      if (!host) return res.status(404).json({ error: 'not_found' });
      const days = await computeBookingDays(firestoreDb, host.uid);
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ displayName: host.profile.displayName || '', days });
    } catch (err) {
      console.error('[Booking] availability error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  });

  app.get('/book/:slug', profilePageLimiter, async (req, res) => {
    if (!firestoreDb) return res.status(503).send('unavailable');
    try {
      const host = await loadHostBySlug(firestoreDb, req.params.slug);
      if (!host) return res.status(404).send('Not found');
      const days = await computeBookingDays(firestoreDb, host.uid);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      setNonceCsp(res);
      return res.send(
        renderBookingPage({
          profile: host.profile,
          days,
          username: host.slug,
          nonce: res.locals.cspNonce,
        })
      );
    } catch (err) {
      console.error('[Booking] page error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.get('/book/:slug/:bookingId.ics', async (req, res) => {
    if (!firestoreDb) return res.status(503).send('unavailable');
    try {
      const host = await loadHostBySlug(firestoreDb, req.params.slug);
      if (!host) return res.status(404).send('Not found');
      const bookingSnap = await firestoreDb
        .collection('bookings')
        .doc(String(req.params.bookingId))
        .get();
      if (!bookingSnap.exists) return res.status(404).send('Not found');
      const booking = bookingSnap.data() || {};
      if (booking.hostUid !== host.uid) return res.status(404).send('Not found');

      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="livocal-${req.params.bookingId}.ics"`
      );
      return res.send(
        bookingIcs({
          booking: { ...booking, id: req.params.bookingId },
          hostName: host.profile.displayName || 'Freelancer',
        })
      );
    } catch (err) {
      console.error('[Booking] ics error:', err.message);
      return res.status(500).send('error');
    }
  });

  app.post('/api/public/book/:slug', bookingLimiter, async (req, res) => {
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
    try {
      const host = await loadHostBySlug(firestoreDb, req.params.slug);
      if (!host) return res.status(404).json({ error: 'not_found' });

      const body = req.body || {};
      const guestName = String(body.guestName || '').trim().slice(0, 80);
      const guestContact = String(body.guestContact || '').trim().slice(0, 120);
      const note = String(body.note || '').trim().slice(0, 500);
      const slot = String(body.slot || '');
      const slotStart = new Date(slot);
      if (
        !guestName ||
        !guestContact ||
        !slot ||
        !Number.isFinite(slotStart.getTime()) ||
        slotStart.getTime() < Date.now() - 60 * 1000
      ) {
        return res.status(400).json({ error: 'invalid' });
      }

      const availSnap = await firestoreDb
        .collection('users')
        .doc(host.uid)
        .collection('availability')
        .get();
      const availability = {};
      availSnap.docs.forEach((doc) => {
        availability[doc.id] = doc.data();
      });
      const timeZone = hostTimeZone(availability);
      const hostDate = hostDateString(slotStart, timeZone);
      const [year, month, day] = hostDate.split('-').map(Number);
      const dateObj = new Date(Date.UTC(year, month - 1, day));
      if (!Number.isFinite(dateObj.getTime())) {
        return res.status(400).json({ error: 'invalid' });
      }

      const config = availability[String(bookingWeekday(dateObj))];
      const slotConfig = config && config.enabled === true
        ? expandWindows(config, hostDate, timeZone, 60).find(
            (row) =>
              Math.abs(row.startAt.getTime() - slotStart.getTime()) < 60 * 1000
          )
        : null;
      if (!slotConfig || slotConfig.endAt <= slotConfig.startAt) {
        return res.status(400).json({ error: 'slot_unavailable' });
      }

      const startAt = slotConfig.startAt;
      const endAt = slotConfig.endAt;

      const buyer = await resolveBuyer(req, firestoreDb);
      const buyerProfile = buyer?.profile || null;
      const guestPhone = normalizeBuyerPhone(guestContact);
      const buyerPhoneHash =
        buyerProfile?.phoneHash ||
        (guestPhone ? hashPhone(guestPhone) : '');

      // Conflict check and write happen in one Firestore transaction so two
      // simultaneous requests for the same slot cannot both succeed.
      const bookingRef = firestoreDb.collection('bookings').doc();
      const nowIso = new Date().toISOString();
      let slotTaken = false;
      await firestoreDb.runTransaction(async (tx) => {
        const existingSnap = await tx.get(
          firestoreDb
            .collection('bookings')
            .where('hostUid', '==', host.uid)
        );
        const conflict = existingSnap.docs
          .map((doc) => doc.data())
          .filter((row) => row.status !== 'cancelled')
          .some(
            (row) =>
              Date.parse(row.startAt) < endAt.getTime() &&
              Date.parse(row.endAt) > startAt.getTime()
          );
        if (conflict) {
          slotTaken = true;
          return;
        }
        tx.set(bookingRef, {
          hostUid: host.uid,
          guestName,
          guestContact,
          guestEmail: isEmail(guestContact) ? guestContact.toLowerCase() : '',
          locale: String(body.locale || 'en').toLowerCase().slice(0, 2),
          note,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          status: 'pending',
          buyerUid: buyerProfile?.uid || buyerProfile?.id || buyer?.uid || '',
          buyerName: buyerProfile?.displayName || guestName,
          buyerPhoneHash,
          hostName: host.profile.displayName || 'Freelancer',
          hostSlug: host.slug || '',
          source: buyerProfile ? 'web' : 'guest',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      });
      if (slotTaken) return res.status(409).json({ error: 'slot_taken' });
      const created = { id: bookingRef.id };

      try {
        if (messagingService) {
          await sendPushToUser(host.uid, {
            notification: {
              title: 'New booking request',
              body: `${guestName} · ${startAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
            },
            data: { type: 'BOOKING_REQUEST', bookingId: created.id },
            android: {
              priority: 'high',
              notification: { channelId: 'livocal_messages', defaultSound: true },
            },
          });
        }
      } catch (pushErr) {
        console.error('[Booking] push failed:', pushErr.message);
      }

      if (isEmail(guestContact)) {
        const template = bookingEmail({
          kind: 'request',
          hostName: host.profile.displayName || 'Freelancer',
          startAt,
          link: publicUrl('/'),
          locale: String(body.locale || 'en'),
        });
        sendEmailOnce({
          firestore: firestoreDb,
          dedupeKey: `booking_request_${created.id}`,
          to: guestContact,
          subject: template.subject,
          html: template.html,
          text: template.text,
          tag: template.tag,
        }).catch(() => {});
      }

      return res.json({
        ok: true,
        id: created.id,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
      });
    } catch (err) {
      console.error('[Booking] create error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  });

  // Host app calls this after confirming/cancelling a booking so the buyer
  // portal gets an in-app notification without needing a Firestore trigger.
  app.post('/api/buyer/booking-status', authenticateRequest, pushLimiter, async (req, res) => {
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
    const bookingId = String(req.body?.bookingId || '').trim();
    const status = String(req.body?.status || '').trim();
    const allowedStatuses = [
      'confirmed',
      'cancelled',
      'rescheduled',
      'reschedule_declined',
    ];
    if (!bookingId || !allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'invalid' });
    }
    try {
      const ref = firestoreDb.collection('bookings').doc(bookingId);
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).json({ error: 'not_found' });
      const booking = snap.data() || {};
      if (booking.hostUid !== req.user.uid) {
        return res.status(403).json({ error: 'forbidden' });
      }
      if (!booking.buyerUid) {
        return res.json({ ok: true, notified: false });
      }
      const requestValue = booking.rescheduleRequestedAt;
      const requestKey =
        status === 'rescheduled' || status === 'reschedule_declined'
          ? !requestValue
            ? ''
            : typeof requestValue === 'string'
              ? requestValue
              : typeof requestValue.toMillis === 'function'
                ? String(requestValue.toMillis())
                : String(requestValue)
          : '';
      const notifyKey = requestKey ? `${status}_${requestKey}` : status;
      if (booking.lastNotifiedKey === notifyKey) {
        return res.json({ ok: true, notified: false, duplicate: true });
      }
      const kind = {
        confirmed: [
          'booking_confirmed',
          'bookingConfirmedTitle',
          'bookingConfirmedBody',
        ],
        cancelled: [
          'booking_cancelled',
          'bookingCancelledTitle',
          'bookingCancelledBody',
        ],
        rescheduled: [
          'booking_rescheduled',
          'rescheduleApprovedTitle',
          'rescheduleApprovedBody',
        ],
        reschedule_declined: [
          'reschedule_declined',
          'rescheduleDeclinedTitle',
          'rescheduleDeclinedBody',
        ],
      }[status];
      await createBuyerNotification(firestoreDb, {
        buyerUid: booking.buyerUid,
        type: kind[0],
        titleKey: kind[1],
        bodyKey: kind[2],
        params: { host: booking.hostName || 'Freelancer' },
        link: `/buyer/bookings/${encodeURIComponent(bookingId)}`,
        dedupeKey: `booking_${bookingId}_${notifyKey}`,
      });
      await ref.set(
        {
          lastNotifiedStatus: status,
          lastNotifiedKey: notifyKey,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      try {
        const contact = booking.buyerUid
          ? await buyerContact(firestoreDb, booking.buyerUid)
          : { email: '', locale: 'en' };
        const recipient = isEmail(booking.guestContact)
          ? booking.guestContact
          : contact.email;
        if (recipient) {
          const emailKind = {
            confirmed: 'confirmed',
            cancelled: 'cancelled',
            rescheduled: 'rescheduled',
            reschedule_declined: 'declined',
          }[status];
          const template = bookingEmail({
            kind: emailKind,
            hostName: booking.hostName || 'Freelancer',
            startAt: booking.startAt,
            link: publicUrl(
              booking.buyerUid
                ? `/buyer/bookings/${encodeURIComponent(bookingId)}`
                : '/buyer/login'
            ),
            locale: booking.locale || contact.locale || 'en',
          });
          sendEmailOnce({
            firestore: firestoreDb,
            dedupeKey: `booking_status_${bookingId}_${notifyKey}`,
            to: recipient,
            subject: template.subject,
            html: template.html,
            text: template.text,
            tag: template.tag,
          }).catch(() => {});
        }
      } catch (emailErr) {
        console.warn('[Buyer] booking email failed:', emailErr.message);
      }

      return res.json({ ok: true, notified: true });
    } catch (err) {
      console.error('[Buyer] booking notification error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  });
}
