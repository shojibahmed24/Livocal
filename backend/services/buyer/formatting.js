/** Buyer portal date/label formatting helpers. */

export function dateValue(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function dateIso(value) {
  const ms = dateValue(value);
  return ms ? new Date(ms).toISOString() : '';
}

export function maskAdminPhone(value) {
  const text = String(value || '').trim();
  return text ? `••••${text.slice(-4)}` : '';
}

export function buyerRescheduleErrorKey(reason) {
  return (
    {
      invalid_time: 'rescheduleInvalidTime',
      too_soon: 'rescheduleTooSoon',
      slot_taken: 'slotTaken',
      cancelled: 'bookingCancelledTitle',
      pending: 'rescheduleAlreadyPending',
      past: 'reschedulePast',
      duration: 'rescheduleInvalidTime',
    }[reason] || 'rescheduleInvalidTime'
  );
}
