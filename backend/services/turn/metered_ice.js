/** Metered TURN credential fetcher with short-lived in-memory caching. */

export function createMeteredIceService({
  apiKey = process.env.METERED_API_KEY?.trim() || '',
  domain = process.env.METERED_DOMAIN?.trim() || 'livocal.metered.live',
  fetchImpl = fetch,
  now = () => Date.now(),
} = {}) {
  const host = String(domain)
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '');
  let cache = { at: 0, servers: null };

  async function fetchMeteredIceServers() {
    const current = now();
    if (cache.servers && current - cache.at < 10 * 60 * 1000) {
      return cache.servers;
    }
    const res = await fetchImpl(
      `https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) throw new Error(`Metered HTTP ${res.status}`);
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('Metered returned no TURN servers');
    }
    cache = { at: current, servers: list };
    return list;
  }

  return { fetchMeteredIceServers };
}
