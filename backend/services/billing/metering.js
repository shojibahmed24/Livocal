const MINUTE_MS = 60_000;
const MAX_BILLABLE_MINUTES = 1440;

/**
 * Total minutes owed for an active translated session at `nowMs`.
 * Minute 1 is charged upfront; each additional elapsed minute boundary adds
 * one billable minute regardless of socket reconnect ticks.
 */
export function billedMinutesAt({
  startedAtMs,
  nowMs,
  maxMinutes = MAX_BILLABLE_MINUTES,
}) {
  const start = Number(startedAtMs) || 0;
  const now = Number(nowMs) || 0;
  const cap = Math.max(
    1,
    Math.min(MAX_BILLABLE_MINUTES, Number(maxMinutes) || MAX_BILLABLE_MINUTES)
  );
  if (start <= 0 || now <= start) return 1;
  return Math.min(cap, Math.max(1, Math.ceil((now - start) / MINUTE_MS)));
}

/** Minutes still owed for a session whose previous deductions are recorded. */
export function minutesDueForSession(session, nowMs = Date.now()) {
  if (!session) return 0;
  const billed = Math.max(0, Number(session.billedMinutes) || 0);
  const startedAtMs = Number(session.startedAtMs) || 0;
  if (startedAtMs <= 0) return 0;
  return Math.max(
    0,
    billedMinutesAt({ startedAtMs, nowMs }) - billed
  );
}
