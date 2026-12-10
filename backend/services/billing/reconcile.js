/**
 * Billing reconciliation helpers. The client may report a duration, but the
 * server only trusts a connect time bounded by the immutable call creation
 * time and the current clock.
 */
export function clampConnectedAtMs({ connectedAtMs, createdAtMs, nowMs }) {
  const now = Number(nowMs) || Date.now();
  const created = Number(createdAtMs) || 0;
  const connected = Number(connectedAtMs) || 0;
  if (connected > 0 && created > 0) {
    return Math.min(now, Math.max(created, connected));
  }
  if (connected > 0) return Math.min(now, connected);
  return created > 0 ? Math.min(created, now) : now;
}

export function expectedBilledMinutes(durationSeconds) {
  const seconds = Math.max(0, Number(durationSeconds) || 0);
  return Math.min(1440, Math.ceil(seconds / 60));
}
