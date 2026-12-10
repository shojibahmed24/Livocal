/**
 * Billing reconciliation helpers. The client may report a duration, but the
 * server only bills a call that actually connected and was metered.
 */
export function clampConnectedAtMs({ connectedAtMs, createdAtMs, nowMs }) {
  const now = Number(nowMs) || Date.now();
  const created = Number(createdAtMs) || 0;
  const connected = Number(connectedAtMs) || 0;
  if (connected <= 0) return 0;
  if (created > 0) return Math.min(now, Math.max(created, connected));
  return Math.min(now, connected);
}

export function expectedBilledMinutes(durationSeconds) {
  const seconds = Math.max(0, Number(durationSeconds) || 0);
  return Math.min(1440, Math.ceil(seconds / 60));
}

/**
 * No ledger row means Gemini never started (unanswered, declined, or the
 * direct-voice fallback). Those calls must never be charged at call-end.
 */
export function shouldReconcile({
  translatedCall,
  callerOwnsBilling,
  alreadyBilled,
  connectedAtMs,
  durationSeconds,
}) {
  return Boolean(
    translatedCall &&
      callerOwnsBilling &&
      Number(alreadyBilled) > 0 &&
      Number(connectedAtMs) > 0 &&
      Number(durationSeconds) > 0
  );
}

/**
 * Heartbeat rows represent one minute each; the final reconciliation row may
 * represent several minutes in `deductedAtEnd`. Count minutes, not records.
 */
export function sumBilledMinutes(records) {
  return records.reduce((total, data) => {
    const value = Number(data?.deductedAtEnd);
    return total + (Number.isFinite(value) && value > 0 ? value : 1);
  }, 0);
}

export function finalBillingRecordId(callId) {
  return `${callId}_end`;
}
