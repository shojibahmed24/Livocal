/**
 * In-memory provider pins per logical call.
 *
 * The first relay setup for a call pins the active provider so later sessions
 * for the same call (callee join, reconnect, swap_languages) cannot migrate
 * providers mid-call. Pins expire after 2 hours and the map is capped so
 * abandoned ringing calls cannot leak memory.
 */
export const PIN_TTL_MS = 2 * 60 * 60 * 1000;
export const MAX_CALL_PINS = 5000;

const callPins = new Map(); // callId -> { providerId, expiresAt }

function normaliseCallId(callId) {
  if (typeof callId !== 'string' && typeof callId !== 'number') return '';
  return String(callId).trim();
}

function normaliseProviderId(providerId) {
  return typeof providerId === 'string' ? providerId.trim().toLowerCase() : '';
}

/**
 * Pins a call to a provider; an existing live pin keeps its first provider
 * and extends its sliding TTL. Returns the effective (existing or newly
 * written) provider id, or null when the callId/providerId is invalid.
 */
export function pinCallProvider(callId, providerId, now = Date.now()) {
  const id = normaliseCallId(callId);
  const provider = normaliseProviderId(providerId);
  if (!id || !provider) return null;

  const existing = callPins.get(id);
  if (existing && existing.expiresAt > now) {
    existing.expiresAt = now + PIN_TTL_MS;
    return existing.providerId;
  }
  if (existing) callPins.delete(id);

  callPins.set(id, { providerId: provider, expiresAt: now + PIN_TTL_MS });
  while (callPins.size > MAX_CALL_PINS) {
    const oldest = callPins.keys().next().value;
    if (oldest === undefined) break;
    callPins.delete(oldest);
  }
  return provider;
}

/**
 * Returns the pinned provider id for a call and slides its TTL forward.
 * Expired pins are evicted before any refresh.
 */
export function getCallProviderPin(callId, now = Date.now()) {
  const id = normaliseCallId(callId);
  if (!id) return null;
  const entry = callPins.get(id);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    callPins.delete(id);
    return null;
  }
  entry.expiresAt = now + PIN_TTL_MS;
  return entry.providerId;
}

/** Drops a call's pin (call finalised or hung up). */
export function clearCallProviderPin(callId) {
  const id = normaliseCallId(callId);
  if (id) callPins.delete(id);
}

/** Removes expired pins; returns how many were removed. */
export function sweepCallProviderPins(now = Date.now()) {
  let removed = 0;
  for (const [id, entry] of callPins) {
    if (entry.expiresAt <= now) {
      callPins.delete(id);
      removed += 1;
    }
  }
  return removed;
}

/** Test helper: clears the in-memory pin map. */
export function _resetCallPinsForTests() {
  callPins.clear();
}
