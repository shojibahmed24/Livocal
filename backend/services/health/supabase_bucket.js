/** Supabase private chat bucket bootstrap and health check with retry backoff. */

export function createSupabaseBucketHealth({
  ready,
  url,
  serviceRoleKey,
  chatBucket,
  fetchImpl = fetch,
  now = () => Date.now(),
  logger = console,
} = {}) {
  let supabaseBucketCache = { at: 0, value: 'unknown', detail: '' };
  let supabaseBucketReady = false;
  let supabaseBucketPromise = null;
  let supabaseBucketFailedAt = 0;
  let supabaseBucketRetryAfterMs = 15000;
  let supabaseCreateDetail = '';

  async function ensureSupabaseBucket() {
    if (!ready) return false;
    if (supabaseBucketReady) return true;
    const current = now();
    if (
      !supabaseBucketPromise &&
      supabaseBucketFailedAt &&
      current - supabaseBucketFailedAt < supabaseBucketRetryAfterMs
    ) {
      return false;
    }
    if (!supabaseBucketPromise) {
      supabaseBucketPromise = (async () => {
        try {
          const check = await fetchImpl(
            `${url}/storage/v1/bucket/${chatBucket}`,
            {
              headers: {
                Authorization: `Bearer ${serviceRoleKey}`,
              },
              signal: AbortSignal.timeout(5000),
            }
          );
          if (check.ok) {
            supabaseBucketReady = true;
            supabaseBucketFailedAt = 0;
            supabaseBucketRetryAfterMs = 15000;
            return true;
          }
          const create = await fetchImpl(`${url}/storage/v1/bucket`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              id: chatBucket,
              name: chatBucket,
              public: false,
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (!create.ok && create.status !== 409) {
            const detail = await create.text().catch(() => '');
            supabaseCreateDetail = `${create.status}:${detail.slice(0, 160)}`;
            logger.error(
              '[Supabase] create bucket',
              create.status,
              detail.slice(0, 200)
            );
            supabaseBucketFailedAt = now();
            supabaseBucketRetryAfterMs = Math.min(
              5 * 60 * 1000,
              supabaseBucketRetryAfterMs * 2
            );
            return false;
          }
          supabaseBucketReady = true;
          supabaseBucketFailedAt = 0;
          supabaseBucketRetryAfterMs = 15000;
          return true;
        } catch (err) {
          logger.error('[Supabase] ensure bucket:', err.message);
          supabaseBucketFailedAt = now();
          supabaseBucketRetryAfterMs = Math.min(
            5 * 60 * 1000,
            supabaseBucketRetryAfterMs * 2
          );
          return false;
        } finally {
          supabaseBucketPromise = null;
        }
      })();
    }
    return supabaseBucketPromise;
  }

  async function checkSupabaseBucket() {
    if (!ready) return 'not_configured';
    if (now() - supabaseBucketCache.at < 60000) {
      return supabaseBucketCache.value;
    }
    await ensureSupabaseBucket();
    let value = 'error';
    let detail = '';
    try {
      const res = await fetchImpl(`${url}/storage/v1/bucket/${chatBucket}`, {
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        value = data.public === true ? 'public' : 'private';
      } else {
        value = `http_${res.status}`;
        detail = (await res.text().catch(() => '')).slice(0, 160);
      }
    } catch (err) {
      value = 'error';
      detail = err.message;
      logger.error('[Supabase] bucket check:', err.message);
    }
    supabaseBucketCache = { at: now(), value, detail };
    return value;
  }

  return {
    ensureSupabaseBucket,
    checkSupabaseBucket,
  };
}
