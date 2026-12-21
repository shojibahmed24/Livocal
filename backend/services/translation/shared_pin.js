/**
 * Firestore-backed per-call provider pins shared across relay instances.
 *
 * Stored at `call_provider_pins/{callId}` with `{ providerId, createdAtMs,
 * expiresAtMs }` using the same sliding 2-hour TTL as the local pin map. Only
 * the Admin SDK can access the collection (`firestore.rules` denies clients).
 * All helpers are best-effort and never throw: callers keep the in-memory pin
 * map as a fast cache and fall back to local resolution if Firestore fails.
 */
import { sanitizeLogText } from './log_safety.js';
import { PIN_TTL_MS } from './pinning.js';

export const CALL_PIN_COLLECTION = 'call_provider_pins';

function normaliseCallId(callId) {
  if (typeof callId !== 'string' && typeof callId !== 'number') return '';
  return String(callId).trim();
}

function normaliseProviderId(providerId) {
  return typeof providerId === 'string' ? providerId.trim().toLowerCase() : '';
}

function warn(message, err) {
  console.warn(
    `[translation] ${message}: ${sanitizeLogText(err?.message || err)}`
  );
}

function snapshotData(snapshot) {
  if (!snapshot || snapshot.exists === false) return undefined;
  return typeof snapshot.data === 'function' ? snapshot.data() : undefined;
}

async function deletePinIfStillStale(firestore, ref, isStale) {
  if (!firestore || typeof firestore.runTransaction !== 'function') {
    await ref.delete();
    return;
  }
  await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshotData(snapshot);
    if (data === undefined || data === null || !isStale(data)) return;
    if (typeof transaction.delete === 'function') {
      transaction.delete(ref);
    } else {
      await ref.delete();
    }
  });
}

/**
 * Reads a shared call pin and slides its TTL forward. Expired pins are
 * best-effort deleted and return null. Invalid ids or Firestore errors also
 * return null.
 */
export async function getSharedCallProviderPin(
  firestore,
  callId,
  nowMs = Date.now()
) {
  const id = normaliseCallId(callId);
  if (!id || firestore == null) return null;
  try {
    const ref = firestore.collection(CALL_PIN_COLLECTION).doc(id);
    const snapshot = await ref.get();
    const data = snapshotData(snapshot);
    if (data === undefined || data === null) return null;

    const provider = normaliseProviderId(data.providerId);
    if (!provider) {
      try {
        await deletePinIfStillStale(
          firestore,
          ref,
          (current) => !normaliseProviderId(current.providerId)
        );
      } catch (err) {
        warn('failed to delete invalid shared provider pin', err);
      }
      return null;
    }

    const expiresAtMs = Number(data.expiresAtMs);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
      try {
        await deletePinIfStillStale(firestore, ref, (current) => {
          const currentExpiresMs = Number(current.expiresAtMs);
          return (
            !normaliseProviderId(current.providerId) ||
            !Number.isFinite(currentExpiresMs) ||
            currentExpiresMs <= nowMs
          );
        });
      } catch (err) {
        warn('failed to delete expired shared provider pin', err);
      }
      return null;
    }

    try {
      await ref.set(
        { expiresAtMs: nowMs + PIN_TTL_MS },
        { merge: true }
      );
    } catch (err) {
      warn('failed to refresh shared provider pin', err);
    }
    return provider;
  } catch (err) {
    warn('failed to read shared provider pin', err);
    return null;
  }
}

/**
 * Reserves the shared pin for a call, first writer wins. Returns the effective
 * (existing live or newly written) normalised provider id, or null for invalid
 * inputs. An optional `isValidProvider` predicate rejects live pins for
 * providers that are no longer registered, replacing them with the requested
 * provider. On Firestore failure logs a sanitized warning and returns the
 * requested normalised provider id so local pinning still works.
 */
export async function reserveSharedCallProviderPin(
  firestore,
  callId,
  providerId,
  nowMs = Date.now(),
  isValidProvider = null
) {
  const id = normaliseCallId(callId);
  const provider = normaliseProviderId(providerId);
  if (!id || !provider) return null;
  if (firestore == null) return provider;

  try {
    const ref = firestore.collection(CALL_PIN_COLLECTION).doc(id);
    const result = await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const data = snapshotData(snapshot);
      const existing = normaliseProviderId(data?.providerId);
      const existingValid =
        existing &&
        (typeof isValidProvider !== 'function' || Boolean(isValidProvider(existing)));
      const expiresAtMs = Number(data?.expiresAtMs);

      if (
        existingValid &&
        Number.isFinite(expiresAtMs) &&
        expiresAtMs > nowMs
      ) {
        transaction.set(
          ref,
          { expiresAtMs: nowMs + PIN_TTL_MS },
          { merge: true }
        );
        return existing;
      }

      transaction.set(
        ref,
        {
          providerId: provider,
          createdAtMs: nowMs,
          expiresAtMs: nowMs + PIN_TTL_MS,
        },
        { merge: true }
      );
      return provider;
    });
    return normaliseProviderId(result) || provider;
  } catch (err) {
    warn('failed to reserve shared provider pin', err);
    return provider;
  }
}

/** Best-effort delete of a call's shared pin (call finalised or hung up). */
export async function clearSharedCallProviderPin(firestore, callId) {
  const id = normaliseCallId(callId);
  if (!id || firestore == null) return;
  try {
    await firestore.collection(CALL_PIN_COLLECTION).doc(id).delete();
  } catch (err) {
    warn('failed to clear shared provider pin', err);
  }
}

/**
 * Deletes up to 100 expired shared pins; returns how many were removed.
 * Errors are caught and logged without throwing.
 */
export async function sweepSharedCallProviderPins(
  firestore,
  nowMs = Date.now()
) {
  if (firestore == null) return 0;
  try {
    const snapshot = await firestore
      .collection(CALL_PIN_COLLECTION)
      .where('expiresAtMs', '<=', nowMs)
      .limit(100)
      .get();
    const docs = Array.isArray(snapshot?.docs) ? snapshot.docs : [];
    if (docs.length === 0) return 0;

    const refs = docs.map(
      (doc) =>
        doc?.ref ||
        firestore.collection(CALL_PIN_COLLECTION).doc(String(doc?.id ?? ''))
    );

    if (typeof firestore.batch === 'function') {
      try {
        const batch = firestore.batch();
        for (const ref of refs) batch.delete(ref);
        await batch.commit();
        return refs.length;
      } catch (err) {
        warn('failed to batch-delete expired shared provider pins', err);
      }
    }

    let deleted = 0;
    for (const ref of refs) {
      try {
        await ref.delete();
        deleted += 1;
      } catch (err) {
        warn('failed to delete expired shared provider pin', err);
      }
    }
    return deleted;
  } catch (err) {
    warn('failed to sweep shared provider pins', err);
    return 0;
  }
}
