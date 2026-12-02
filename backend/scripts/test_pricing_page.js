import assert from 'node:assert/strict';
import { renderPricingPage } from '../pages/pricing_page.js';
import { OFFICIAL_PACKS } from '../services/billing/packs.js';

const html = renderPricingPage({ origin: 'https://livocal.app' });

for (const pack of Object.values(OFFICIAL_PACKS)) {
  const bdt = `৳${pack.priceBdt.toLocaleString('en-US')}`;
  assert.ok(html.includes(bdt), `missing BDT price ${bdt} for ${pack.id}`);
  assert.ok(html.includes(`$${pack.priceUsdt}`), `missing USD price for ${pack.id}`);
  assert.ok(html.includes(`${pack.baseMinutes}`), `missing minutes for ${pack.id}`);
}

assert.ok(html.includes('/site/brand.css'), 'pricing page must load the brand stylesheet');
assert.ok(html.includes('canonical'), 'pricing page must expose a canonical URL');
assert.ok(html.includes('/privacy-policy'), 'pricing footer must link privacy');
assert.ok(html.includes('/terms-of-service'), 'pricing footer must link terms');
assert.ok(html.includes('/delete-account'), 'pricing footer must link account deletion');
assert.ok(
  html.toLowerCase().includes('same-language'),
  'pricing page must state that same-language calls are free'
);

console.log('pricing page checks passed');
