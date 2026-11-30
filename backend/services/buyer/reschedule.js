export const RESCHEDULE_MIN_LEAD_MS = 5 * 60 * 1000;

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }
  if (typeof value?.toMillis === 'function') {
    const ms = value.toMillis();
    return Number.isFinite(ms) ? new Date(ms) : null;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * Pure validation for a buyer reschedule request. The caller supplies the
 * host's other active bookings so this stays testable without Firestore.
 */
export function validateReschedule({
  booking,
  requestedStartAt,
  requestedEndAt,
  now = Date.now(),
  conflicts = [],
}) {
  if (!booking) return { ok: false, reason: 'not_found' };
  if (String(booking.status || '') === 'cancelled') {
    return { ok: false, reason: 'cancelled' };
  }
  const bookingEnd = toDate(booking.endAt);
  if (bookingEnd && bookingEnd.getTime() <= Number(now)) {
    return { ok: false, reason: 'past' };
  }
  if (String(booking.rescheduleStatus || '') === 'pending') {
    return { ok: false, reason: 'pending' };
  }

  const start = toDate(requestedStartAt);
  const end = toDate(requestedEndAt);
  if (!start || !end || end.getTime() <= start.getTime()) {
    return { ok: false, reason: 'invalid_time' };
  }
  if (start.getTime() < Number(now) + RESCHEDULE_MIN_LEAD_MS) {
    return { ok: false, reason: 'too_soon' };
  }

  const originalStart = toDate(booking.startAt);
  const originalEnd = toDate(booking.endAt);
  const duration =
    originalStart && originalEnd
      ? originalEnd.getTime() - originalStart.getTime()
      : 0;
  if (duration > 0 && end.getTime() - start.getTime() !== duration) {
    return { ok: false, reason: 'duration' };
  }

  const overlap = (Array.isArray(conflicts) ? conflicts : []).some((other) => {
    if (!other || other.id === booking.id) return false;
    if (String(other.status || '') === 'cancelled') return false;
    const pending = String(other.rescheduleStatus || '') === 'pending';
    const otherStart = toDate(
      pending ? other.requestedStartAt || other.startAt : other.startAt
    );
    const otherEnd = toDate(
      pending ? other.requestedEndAt || other.endAt : other.endAt
    );
    if (!otherStart || !otherEnd) return false;
    return otherStart.getTime() < end.getTime() &&
      otherEnd.getTime() > start.getTime();
  });
  if (overlap) return { ok: false, reason: 'slot_taken' };

  return {
    ok: true,
    reason: '',
    requestedStartAt: start,
    requestedEndAt: end,
  };
}
