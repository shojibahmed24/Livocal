/** Minute-pack configuration and deposit gateway configuration with caching. */

import { normalizePacks } from './packs.js';

export const MINUTE_PACKS_DOC = 'minute_packs';

export function createBillingCatalog({
  getFirestore,
  getEnv = () => process.env,
  normalizePacksFn = normalizePacks,
  now = () => Date.now(),
} = {}) {
  let minutePacksCache = { at: 0, packs: null };

  async function getBillingPacks({ fresh = false } = {}) {
    const firestoreDb = getFirestore();
    if (!firestoreDb) return normalizePacksFn(null);
    const current = now();
    if (!fresh && minutePacksCache.packs && current - minutePacksCache.at < 60_000) {
      return minutePacksCache.packs;
    }
    try {
      const doc = await firestoreDb
        .collection('system_config')
        .doc(MINUTE_PACKS_DOC)
        .get();
      const stored = doc.exists ? (doc.data() || {}).packs : null;
      const packs = normalizePacksFn(stored);
      minutePacksCache = { at: current, packs };
      return packs;
    } catch (err) {
      console.warn('[MinutePacks] load failed:', err.message);
      return minutePacksCache.packs || normalizePacksFn(null);
    }
  }

  function invalidateMinutePacksCache() {
    minutePacksCache = { at: 0, packs: null };
  }

  // Helper to read active deposit gateway configurations (with Firestore fallback for cloud permanence)
  async function getDepositGateways() {
    const firestoreDb = getFirestore();
    let docData = null;
    if (firestoreDb) {
      try {
        const doc = await firestoreDb
          .collection('system_config')
          .doc('deposit_gateways')
          .get();
        if (doc.exists) {
          docData = doc.data();
        }
      } catch (e) {
        // Non-blocking fallback
      }
    }

    const env = getEnv() || {};
    const bkashNum = (docData?.bkashNumber || env.BKASH_NUMBER || '').trim();
    const nagadNum = (docData?.nagadNumber || env.NAGAD_NUMBER || '').trim();
    const binancePayId = (docData?.binancePayId || env.BINANCE_PAY_ID || '').trim();
    const trc20Addr = (docData?.cryptoUsdtTrc20 || env.CRYPTO_USDT_TRC20 || '').trim();
    const bep20Addr = (docData?.cryptoUsdtBep20 || env.CRYPTO_USDT_BEP20 || '').trim();

    return { bkashNum, nagadNum, binancePayId, trc20Addr, bep20Addr };
  }

  return {
    getBillingPacks,
    invalidateMinutePacksCache,
    getDepositGateways,
  };
}
