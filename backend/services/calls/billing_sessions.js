/** Active live-call billing sessions and callee socket cleanup state. */

export function createCallBillingSessions({
  getFirestore,
  clearCallProviderPin,
  clearSharedCallProviderPin,
  finalizeCallBilling,
  openReadyState = 1,
  now = () => Date.now(),
  logger = console,
} = {}) {
  // Global Map of Active Call Billing Sessions keyed by callId (or uid if standalone)
  // Preserves billing cadence and prevents double-billing across WebSocket reconnects
  const callBillingSessions = new Map();
  // Callees can finish Gemini setup before the caller's async billing session is
  // registered. Hold their socket + translation start callback until the caller's
  // persistent session exists.
  const pendingCalleeSockets = new Map();
  // A callee that is already linked to a live session. Kept separately so a
  // caller reconnect can re-adopt the still-connected callee.
  const linkedCalleeSockets = new Map();

  function closeAssociatedCalleeSockets(key, reason = 'caller_session_ended') {
    const pending = pendingCalleeSockets.get(key);
    pendingCalleeSockets.delete(key);
    const linked = linkedCalleeSockets.get(key);
    linkedCalleeSockets.delete(key);
    const sockets = new Set();
    if (pending) sockets.add(pending.ws || pending);
    if (linked) sockets.add(linked);
    for (const ws of sockets) {
      if (!ws || ws.readyState !== openReadyState) continue;
      try {
        ws.send(JSON.stringify({ type: 'call_ended', reason }));
      } catch (_) {}
      try {
        ws.close(1000, 'Call ended');
      } catch (_) {}
    }
  }

  function finalizeBillingSession(key) {
    if (!key) return;
    const firestoreDb = getFirestore();
    clearCallProviderPin(key);
    void clearSharedCallProviderPin(firestoreDb, key);
    closeAssociatedCalleeSockets(key);
    const session = callBillingSessions.get(key);
    if (!session || session.finalized) return;
    session.finalized = true;
    session.finalizedAtMs = now();
    if (session.disconnectTimer) {
      clearTimeout(session.disconnectTimer);
      session.disconnectTimer = null;
    }
    if (session.meteringInterval) {
      clearInterval(session.meteringInterval);
      session.meteringInterval = null;
    }
    callBillingSessions.delete(key);
    logger.log(`[Billing] Session finalized and cleaned up for: ${key}`);

    // Reconcile from server truth on every finalization path, queued behind any
    // in-flight metering transaction so a close near a tick cannot double-charge.
    if (firestoreDb && session.callId && session.callerUid) {
      const prior = Promise.resolve(session.billingInFlight).catch(() => {});
      prior
        .then(() =>
          finalizeCallBilling({
            firestore: firestoreDb,
            callId: session.callId,
            callerUid: session.callerUid,
            nowMs: now(),
          })
        )
        .then((result) => {
          if (result && result.status !== 200) {
            logger.warn(
              `[Billing] Finalize reconciliation for ${key} returned ${result.status}`
            );
          }
        })
        .catch((reconcileErr) => {
          logger.error(
            `[Billing] Finalize reconciliation failed for ${key}:`,
            reconcileErr.message
          );
        });
    }
  }

  return {
    callBillingSessions,
    pendingCalleeSockets,
    linkedCalleeSockets,
    closeAssociatedCalleeSockets,
    finalizeBillingSession,
  };
}
