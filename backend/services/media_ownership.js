import crypto from 'crypto';
import {
  parseCloudinaryUrl,
  privateFilePathFromUrl,
} from './media_cleanup.js';

/** True when a private relay URL belongs to the object-prefix owner. */
export function ownsPrivateMediaUrl(url, uid) {
  const owner = String(uid || '').trim();
  if (!owner) return false;
  const filePath = privateFilePathFromUrl(url);
  if (!filePath || filePath.includes('\\')) return false;
  const parts = filePath.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    return false;
  }
  if (parts[0] === 'status') {
    return parts.length >= 3 && parts[1] === owner;
  }
  if (parts[0] === 'chat') {
    return parts.length >= 4 && parts[1] === owner;
  }
  return false;
}

/** Deterministic document id for a Cloudinary asset. */
export function mediaAssetDocId(url) {
  const parsed = parseCloudinaryUrl(url);
  if (!parsed) return null;
  return crypto
    .createHash('sha256')
    .update(`${parsed.type}:${parsed.publicId}`)
    .digest('hex');
}

/** Registers an uploaded Cloudinary asset for its owner (server-side only). */
export async function recordMediaAsset({
  firestore,
  uid,
  url,
  kind = 'media',
}) {
  if (!firestore || !uid) return false;
  const id = mediaAssetDocId(url);
  if (!id) return false;
  try {
    await firestore.collection('media_assets').doc(id).set(
      {
        ownerUid: String(uid),
        url: String(url),
        kind: String(kind || 'media'),
        createdAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn('[MediaOwnership] record failed:', err?.message || err);
    return false;
  }
}

/**
 * Ownership gate for delete call sites. Private paths carry the owner uid in
 * their prefix; Cloudinary assets must be present in the server-owned
 * media_assets registry.
 */
export async function isMediaOwnedByUid({ firestore, uid, url }) {
  if (!uid || !url || typeof url !== 'string') return false;
  if (ownsPrivateMediaUrl(url, uid)) return true;
  if (!privateFilePathFromUrl(url)) {
    const id = mediaAssetDocId(url);
    if (!id || !firestore) return false;
    try {
      const snap = await firestore.collection('media_assets').doc(id).get();
      return Boolean(
        snap?.exists && String(snap.data()?.ownerUid || '') === String(uid)
      );
    } catch (err) {
      console.warn('[MediaOwnership] lookup failed:', err?.message || err);
    }
  }
  return false;
}
