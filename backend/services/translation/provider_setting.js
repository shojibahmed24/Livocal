/**
 * Firestore-backed admin selection for the active realtime translation
 * provider.
 *
 * Stored at `system_config/realtime_translation_provider` and cached in memory
 * for 30 seconds so call setup does not read Firestore on every socket. On a
 * read error the last cached value is used; keys/secrets are never stored here.
 */
import { sanitizeLogText } from './log_safety.js';

export const PROVIDER_SETTING_DOC = 'realtime_translation_provider';

const SETTING_COLLECTION = 'system_config';
const CACHE_TTL_MS = 30 * 1000;

let cachedSetting = null; // { value: string | null, fetchedAt: number }

function normaliseProviderId(value) {
  if (typeof value !== 'string') return null;
  const id = value.trim().toLowerCase();
  return id || null;
}

/** Clears the cached provider setting so the next read hits Firestore. */
export function invalidateStoredProviderCache() {
  cachedSetting = null;
}

/**
 * Reads the admin-selected provider id, or null when unset/unreadable.
 *
 * `fresh` skips the in-memory cache (used by admin pages and the boot probe).
 */
export async function getStoredProvider(db, { fresh = false } = {}) {
  if (db == null) return null;

  const now = Date.now();
  if (
    !fresh &&
    cachedSetting &&
    now - cachedSetting.fetchedAt < CACHE_TTL_MS
  ) {
    return cachedSetting.value;
  }

  try {
    const snapshot = await db
      .collection(SETTING_COLLECTION)
      .doc(PROVIDER_SETTING_DOC)
      .get();
    const data =
      snapshot?.exists === false ? undefined : snapshot?.data?.();
    const value = normaliseProviderId(data?.provider);
    cachedSetting = { value, fetchedAt: Date.now() };
    return value;
  } catch (err) {
    console.warn(
      `[translation] failed to read stored provider setting: ${sanitizeLogText(
        err?.message || err
      )}`
    );
    return cachedSetting ? cachedSetting.value : null;
  }
}

/** Persists the admin-selected provider id and invalidates the cache. */
export async function saveStoredProvider(db, providerId) {
  if (db == null) return;
  await db
    .collection(SETTING_COLLECTION)
    .doc(PROVIDER_SETTING_DOC)
    .set(
      {
        provider: providerId,
        updatedAt: new Date().toISOString(),
        updatedBy: 'admin',
      },
      { merge: true }
    );
  invalidateStoredProviderCache();
}

/** Removes the stored override and invalidates the cache. */
export async function resetStoredProvider(db) {
  if (db == null) return;
  await db
    .collection(SETTING_COLLECTION)
    .doc(PROVIDER_SETTING_DOC)
    .delete();
  invalidateStoredProviderCache();
}
