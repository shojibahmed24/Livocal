/**
 * Single source of truth for the minute packs.
 *
 * `OFFICIAL_PACKS` holds the launch defaults. Production values live in
 * Firestore `system_config/minute_packs` and are editable from the admin
 * panel; `normalizePacks` merges stored values over these defaults and
 * `validatePacksInput` rejects bad admin submissions.
 *
 * `PLAY_PRODUCTS` maps the Google Play consumable ids to the same pack ids so
 * the tables cannot drift. The app reads minutes and BDT/USDT prices from the
 * backend (`/api/wallet/deposit-info`), never from hardcoded client values.
 */

export const OFFICIAL_PACKS = {
  starter_60: {
    id: 'starter_60',
    name: 'স্টার্টার প্যাক (Starter Pack)',
    baseMinutes: 60,
    priceBdt: 1200,
    priceUsdt: 10,
  },
  pro_180: {
    id: 'pro_180',
    name: 'ফ্রিল্যান্সার প্রো (Freelancer Pro)',
    baseMinutes: 180,
    priceBdt: 3000,
    priceUsdt: 25,
  },
  agency_500: {
    id: 'agency_500',
    name: 'এজেন্সি প্যাক (Agency / Heavy Pack)',
    baseMinutes: 500,
    priceBdt: 7200,
    priceUsdt: 60,
  },
};

export const PACK_IDS = Object.keys(OFFICIAL_PACKS);

export const PACK_LIMITS = {
  baseMinutes: { min: 1, max: 10000 },
  priceBdt: { min: 1, max: 10000000 },
  priceUsdt: { min: 1, max: 1000000 },
};

const FIELD_ALIASES = {
  baseMinutes: ['baseMinutes', 'minutes'],
  priceBdt: ['priceBdt', 'bdt'],
  priceUsdt: ['priceUsdt', 'usdt'],
};

function readInt(raw, field) {
  for (const key of FIELD_ALIASES[field]) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    const value = Number(raw[key]);
    if (Number.isInteger(value)) return value;
    return NaN;
  }
  return undefined;
}

/** Deep copy of the launch defaults. */
export function defaultPacks() {
  return Object.fromEntries(
    PACK_IDS.map((id) => [id, { ...OFFICIAL_PACKS[id] }])
  );
}

/**
 * Merge stored pack values over the defaults. Invalid or missing values fall
 * back to the default for that pack so a bad document can never break sales.
 */
export function normalizePacks(input) {
  const stored = input && typeof input === 'object' ? input : {};
  const result = {};
  for (const id of PACK_IDS) {
    const base = OFFICIAL_PACKS[id];
    const raw =
      stored[id] && typeof stored[id] === 'object' ? stored[id] : {};
    const pack = { ...base };
    for (const field of Object.keys(PACK_LIMITS)) {
      const value = readInt(raw, field);
      const limit = PACK_LIMITS[field];
      if (
        value !== undefined &&
        Number.isInteger(value) &&
        value >= limit.min &&
        value <= limit.max
      ) {
        pack[field] = value;
      }
    }
    result[id] = pack;
  }
  return result;
}

/**
 * P2P conversion uses the middle pack (Pro) so a client-side constant can
 * never drift from the admin-editable prices.
 */
export function minutesPerUsdFromPacks(packs) {
  const pack =
    packs?.pro_180 ||
    packs?.starter_60 ||
    (packs && typeof packs === 'object' ? Object.values(packs)[0] : null);
  const minutes = Number(pack?.baseMinutes) || 0;
  const usd = Number(pack?.priceUsdt) || 0;
  if (minutes > 0 && usd > 0) {
    return Math.round((minutes / usd) * 100) / 100;
  }
  return 7;
}

/**
 * Strict validation for the admin form. Unlike normalizePacks this never
 * silently substitutes defaults: every pack and field must be present.
 */
export function validatePacksInput(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'missing_input' };
  }
  const packs = {};
  for (const id of PACK_IDS) {
    const raw = input[id];
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: `missing_${id}` };
    }
    const pack = { ...OFFICIAL_PACKS[id] };
    for (const field of Object.keys(PACK_LIMITS)) {
      const value = readInt(raw, field);
      const limit = PACK_LIMITS[field];
      if (
        value === undefined ||
        !Number.isInteger(value) ||
        value < limit.min ||
        value > limit.max
      ) {
        return { ok: false, error: `invalid_${id}_${field}` };
      }
      pack[field] = value;
    }
    packs[id] = pack;
  }
  return { ok: true, packs };
}

export const PLAY_PRODUCTS = {
  livocal_minutes_60: {
    packId: 'starter_60',
    minutes: OFFICIAL_PACKS.starter_60.baseMinutes,
    priceUsdt: OFFICIAL_PACKS.starter_60.priceUsdt,
  },
  livocal_minutes_180: {
    packId: 'pro_180',
    minutes: OFFICIAL_PACKS.pro_180.baseMinutes,
    priceUsdt: OFFICIAL_PACKS.pro_180.priceUsdt,
  },
  livocal_minutes_500: {
    packId: 'agency_500',
    minutes: OFFICIAL_PACKS.agency_500.baseMinutes,
    priceUsdt: OFFICIAL_PACKS.agency_500.priceUsdt,
  },
};
