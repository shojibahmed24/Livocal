/**
 * Single source of truth for the minute packs.
 *
 * `OFFICIAL_PACKS` drives the app's pack cards and the manual payment
 * requests; `PLAY_PRODUCTS` maps the Google Play consumable ids to the same
 * minutes and USD list price so the two tables cannot drift.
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
