import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  OFFICIAL_PACKS,
  PACK_IDS,
  minutesPerUsdFromPacks,
  normalizePacks,
  validatePacksInput,
} from '../services/billing/packs.js';
import { playProductFor } from '../services/billing/play.js';
import { renderPricingPage } from '../pages/pricing_page.js';
import { renderAdminPacks } from '../pages/admin_packs.js';

// Defaults are returned untouched when nothing is stored.
const defaults = normalizePacks(null);
for (const id of PACK_IDS) {
  assert.deepEqual(defaults[id], OFFICIAL_PACKS[id]);
}

// Stored values override defaults; invalid values fall back per field.
const merged = normalizePacks({
  pro_180: { baseMinutes: 200, priceBdt: 3200, priceUsdt: 27 },
  agency_500: { baseMinutes: 0, priceBdt: 'nope', priceUsdt: 70 },
  unknown_pack: { baseMinutes: 10 },
});
assert.equal(merged.pro_180.baseMinutes, 200);
assert.equal(merged.pro_180.priceBdt, 3200);
assert.equal(merged.pro_180.priceUsdt, 27);
assert.equal(merged.agency_500.baseMinutes, OFFICIAL_PACKS.agency_500.baseMinutes);
assert.equal(merged.agency_500.priceBdt, OFFICIAL_PACKS.agency_500.priceBdt);
assert.equal(merged.agency_500.priceUsdt, 70);
assert.equal(merged.unknown_pack, undefined);

// Admin validation is strict.
const validInput = Object.fromEntries(
  PACK_IDS.map((id) => [
    id,
    {
      baseMinutes: OFFICIAL_PACKS[id].baseMinutes,
      priceBdt: OFFICIAL_PACKS[id].priceBdt,
      priceUsdt: OFFICIAL_PACKS[id].priceUsdt,
    },
  ])
);
assert.equal(validatePacksInput(validInput).ok, true);
assert.equal(
  validatePacksInput({
    ...validInput,
    starter_60: { ...validInput.starter_60, priceBdt: 0 },
  }).ok,
  false
);
const missing = { ...validInput };
delete missing.agency_500;
assert.equal(validatePacksInput(missing).ok, false);
assert.equal(validatePacksInput(null).ok, false);

// Play product minutes follow the dynamic pack.
const playPacks = normalizePacks({
  starter_60: { baseMinutes: 75, priceBdt: 1500, priceUsdt: 12 },
});
assert.equal(playProductFor('livocal_minutes_60', playPacks).minutes, 75);
assert.equal(playProductFor('livocal_minutes_60', playPacks).priceUsdt, 12);
assert.equal(playProductFor('livocal_minutes_60').minutes, 60);

// P2P minute conversion follows the middle pack, not a client hardcode.
assert.equal(minutesPerUsdFromPacks(defaults), 7.2);
assert.equal(
  minutesPerUsdFromPacks(
    normalizePacks({
      pro_180: { baseMinutes: 200, priceBdt: 3000, priceUsdt: 25 },
    })
  ),
  8
);
const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
assert.match(serverSource, /\/api\/wallet\/p2p-rate/);
assert.match(serverSource, /minutesPerUsdFromPacks/);

// The public pricing page renders backend prices, not constants.
const pricing = renderPricingPage({
  origin: 'https://livocal.app',
  assetVersion: 'abc123',
  packs: normalizePacks({
    starter_60: { baseMinutes: 50, priceBdt: 999, priceUsdt: 9 },
  }),
});
assert.ok(pricing.includes('৳999'));
assert.ok(pricing.includes('$9'));
assert.ok(pricing.includes('50'));

// The admin editor renders every pack field and the CSRF token.
const admin = renderAdminPacks({ packs: defaults, csrf: 'csrf-token' });
assert.ok(admin.includes('name="minutes_starter_60"'));
assert.ok(admin.includes('name="bdt_pro_180"'));
assert.ok(admin.includes('name="usdt_agency_500"'));
assert.ok(admin.includes('csrf-token'));
assert.ok(admin.includes('Reset to defaults'));

console.log('minute pack checks passed');
