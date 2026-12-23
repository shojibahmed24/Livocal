/** Public profile/booking data loaders used by share, booking and reviews pages. */

import {
  bookingWeekday,
  expandWindows,
  hostDateString,
  hostTimeZone,
  shortName,
  ymd,
} from './time.js';

export async function loadHostBySlug(firestore, rawSlug) {
  if (!firestore) return null;
  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(slug)) return null;
  const claim = await firestore.collection('profiles_slug').doc(slug).get();
  const uid = claim.exists ? claim.data()?.uid || '' : '';
  if (!uid) return null;
  const snap = await firestore.collection('profiles').doc(uid).get();
  if (!snap.exists) return null;
  const profile = snap.data() || {};
  if (profile.published !== true) return null;
  return { uid, slug, profile };
}

export async function computeBookingDays(firestore, uid, nowMs = Date.now()) {
  const availSnap = await firestore
    .collection('users')
    .doc(uid)
    .collection('availability')
    .get();
  const availability = {};
  availSnap.docs.forEach((doc) => {
    availability[doc.id] = doc.data();
  });

  const bookingsSnap = await firestore
    .collection('bookings')
    .where('hostUid', '==', uid)
    .get();
  const booked = bookingsSnap.docs
    .map((doc) => doc.data())
    .filter((row) => row.status !== 'cancelled')
    .map((row) => ({ start: Date.parse(row.startAt), end: Date.parse(row.endAt) }))
    .filter((row) => Number.isFinite(row.start) && Number.isFinite(row.end));

  const days = [];
  const now = new Date(nowMs);
  // Enumerate host-local calendar days, not the server's UTC days.
  const todayParts = hostDateString(now, hostTimeZone(availability))
    .split('-')
    .map(Number);

  for (let i = 0; i < 14; i++) {
    const date = new Date(
      Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2] + i)
    );
    const config = availability[String(bookingWeekday(date))];
    if (!config || config.enabled !== true) continue;

    const timeZone = config.timezone || 'UTC';
    const slots = expandWindows(config, ymd(date), timeZone, 60)
      .filter((slot) => slot.startAt.getTime() > nowMs)
      .filter(
        (slot) =>
          !booked.some(
            (row) =>
              row.start < slot.endAt.getTime() &&
              row.end > slot.startAt.getTime()
          )
      )
      .map((slot) => ({
        start: slot.start,
        end: slot.end,
        startAt: slot.startAt.toISOString(),
        endAt: slot.endAt.toISOString(),
      }));
    if (slots.length > 0) {
      days.push({
        date: ymd(date),
        label: date.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          weekday: 'short',
          timeZone: 'UTC',
        }),
        slots: slots.map((slot) => ({
          start: slot.start,
          end: slot.end,
          startAt: slot.startAt,
          endAt: slot.endAt,
        })),
      });
    }
  }
  return days;
}

export async function loadRecentReviews(firestore, uid) {
  const snap = await firestore
    .collection('reviews')
    .where('targetUid', '==', uid)
    .get();
  const rows = snap.docs
    .map((doc) => doc.data())
    .filter((row) => Number(row.rating) > 0)
    .sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    )
    .slice(0, 3);

  const reviews = [];
  for (const row of rows) {
    let name = 'Client';
    try {
      const userSnap = await firestore
        .collection('users')
        .doc(String(row.raterUid))
        .get();
      if (userSnap.exists) {
        name = shortName(userSnap.data()?.name || '');
      }
    } catch (err) {
      // Name is optional.
    }
    reviews.push({
      name,
      rating: Number(row.rating) || 5,
      comment: row.comment || '',
    });
  }
  return reviews;
}
