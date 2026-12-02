/**
 * Media lifecycle cleanup for the three storage backends.
 *
 * - Cloudinary holds public profile/status/portfolio media.
 * - Supabase holds private chat attachments (served through the relay proxy).
 * - Firebase Storage holds legacy avatars/attachments from older builds.
 *
 * Account deletion, status expiry and "delete for everyone" must remove the
 * bytes as well as the Firestore row; otherwise the privacy policy and Play
 * data-deletion declaration are untrue.
 */

const CLOUDINARY_TYPE = new Set(['image', 'raw', 'video']);

/** Extracts { type, publicId } from a Cloudinary secure_url, or null. */
export function parseCloudinaryUrl(url) {
  if (!url || typeof url !== 'string') return null;
  if (!url.includes('res.cloudinary.com')) return null;
  const match = url.match(
    /res\.cloudinary\.com\/[^/]+\/(image|raw|video)\/upload\/(?:v\d+\/)?([^?#]+)/
  );
  if (!match) return null;
  const type = match[1];
  let publicId = decodeURIComponent(match[2]);
  if (type !== 'raw') {
    publicId = publicId.replace(/\.[^./]+$/, '');
  }
  return { type, publicId };
}

/** Extracts the Supabase object path from an authenticated relay URL. */
export function privateFilePathFromUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const marker = '/api/files/private/';
  const at = url.indexOf(marker);
  if (at < 0) return null;
  const raw = url.slice(at + marker.length).split(/[?#]/)[0];
  if (!raw) return null;
  try {
    const decoded = decodeURIComponent(raw);
    return decoded.includes('..') ? null : decoded;
  } catch (_) {
    return null;
  }
}

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function cloudinaryOptions(overrides = {}) {
  return {
    cloudName:
      overrides.cloudName || process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
    apiKey: overrides.apiKey || process.env.CLOUDINARY_API_KEY?.trim() || '',
    apiSecret:
      overrides.apiSecret || process.env.CLOUDINARY_API_SECRET?.trim() || '',
    fetchImpl: overrides.fetchImpl || fetch,
  };
}

/**
 * Deletes Cloudinary assets by URL. Public IDs are grouped by resource type;
 * the Admin API accepts up to 100 per call. Returns the number of URLs sent.
 */
export async function deleteCloudinaryUrls(urls, overrides = {}) {
  const { cloudName, apiKey, apiSecret, fetchImpl } = cloudinaryOptions(overrides);
  if (!cloudName || !apiKey || !apiSecret) return 0;

  const byType = new Map();
  for (const url of new Set(urls)) {
    const parsed = parseCloudinaryUrl(url);
    if (!parsed || !CLOUDINARY_TYPE.has(parsed.type)) continue;
    if (!byType.has(parsed.type)) byType.set(parsed.type, new Set());
    byType.get(parsed.type).add(parsed.publicId);
  }

  let sent = 0;
  const auth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
  for (const [type, ids] of byType.entries()) {
    for (const batch of chunk([...ids], 100)) {
      const query = new URLSearchParams();
      batch.forEach((id) => query.append('public_ids[]', id));
      const res = await fetchImpl(
        `https://api.cloudinary.com/v1_1/${cloudName}/resources/${type}/upload?${query}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Basic ${auth}` },
          signal: AbortSignal.timeout(15000),
        }
      );
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(
          `Cloudinary delete ${type} failed: ${res.status} ${detail.slice(0, 160)}`
        );
      }
      sent += batch.length;
    }
  }
  return sent;
}

function supabaseOptions(overrides = {}) {
  return {
    baseUrl:
      (overrides.baseUrl || process.env.SUPABASE_URL || '').replace(/\/$/, ''),
    serviceKey:
      overrides.serviceKey ||
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      '',
    bucket:
      overrides.bucket ||
      process.env.SUPABASE_CHAT_BUCKET?.trim() ||
      'chat-files',
    fetchImpl: overrides.fetchImpl || fetch,
  };
}

/** Recursively lists object paths under a prefix (folders are traversed). */
export async function listSupabaseObjects(prefix, overrides = {}) {
  const { baseUrl, serviceKey, bucket, fetchImpl } = supabaseOptions(overrides);
  if (!baseUrl || !serviceKey) return [];
  const out = [];

  async function walk(dir, depth) {
    if (depth > 8) return;
    const res = await fetchImpl(
      `${baseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prefix: dir,
          limit: 1000,
          offset: 0,
          sortBy: { column: 'name', order: 'asc' },
        }),
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Supabase list failed: ${res.status} ${detail.slice(0, 160)}`
      );
    }
    const items = await res.json().catch(() => []);
    for (const item of Array.isArray(items) ? items : []) {
      const name = String(item?.name || '');
      if (!name) continue;
      const full = `${dir}${name}`;
      if (item?.id) {
        out.push(full);
      } else {
        await walk(`${full}/`, depth + 1);
      }
    }
  }

  const normalised = prefix.endsWith('/') ? prefix : `${prefix}/`;
  await walk(normalised, 0);
  return out;
}

/** Deletes explicit Supabase object paths (batches of 100). */
export async function deleteSupabaseObjects(paths, overrides = {}) {
  const { baseUrl, serviceKey, bucket, fetchImpl } = supabaseOptions(overrides);
  if (!baseUrl || !serviceKey) return 0;
  const unique = [...new Set(paths)].filter(Boolean);
  let deleted = 0;
  for (const batch of chunk(unique, 100)) {
    const res = await fetchImpl(
      `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: batch }),
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Supabase delete failed: ${res.status} ${detail.slice(0, 160)}`
      );
    }
    deleted += batch.length;
  }
  return deleted;
}

/** Deletes every object under a prefix, including nested sender folders. */
export async function deleteSupabasePrefix(prefix, overrides = {}) {
  const paths = await listSupabaseObjects(prefix, overrides);
  if (paths.length === 0) return 0;
  return deleteSupabaseObjects(paths, overrides);
}

/**
 * Best-effort deletion for one media URL. Cloudinary links delete the asset;
 * authenticated `/api/files/private/...` links delete the Supabase object.
 * Legacy Firebase Storage links are ignored here (the account-delete prefix
 * sweep still covers them).
 */
export async function deleteMediaUrl(url, overrides = {}) {
  if (!url || typeof url !== 'string') return 0;
  const privatePath = privateFilePathFromUrl(url);
  if (privatePath) {
    return deleteSupabaseObjects([privatePath], overrides);
  }
  if (url.includes('res.cloudinary.com')) {
    return deleteCloudinaryUrls([url], overrides);
  }
  return 0;
}
