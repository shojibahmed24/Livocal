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
assert.ok(!html.includes('Available now'), 'pricing must not contradict the launch/waitlist copy');
assert.ok(html.includes('Free during launch'), 'free plan label should match launch copy');
assert.ok(html.includes('Planned'), 'premium plan should be marked planned, not available');
assert.ok(html.includes('stay in your balance until used'), 'minute expiry wording must match terms');
assert.ok(!html.includes('never expire while balances stay active'), 'old contradictory expiry copy removed');

console.log('pricing page checks passed');
