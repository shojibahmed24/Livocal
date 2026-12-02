'use strict';

import { OFFICIAL_PACKS } from '../services/billing/packs.js';

/**
 * Public pricing page.
 *
 * Shows the two subscription tiers (Free / Premium $5) plus the official
 * minute packs from `services/billing/packs.js`, so the web page and the app
 * can never drift apart.
 */

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PACK_META = {
  starter_60: {
    label: 'Starter',
    badge: '',
    blurb: 'Try translated calling or keep a small balance.',
  },
  pro_180: {
    label: 'Freelancer Pro',
    badge: 'Most popular',
    blurb: 'For freelancers who take client calls every week.',
  },
  agency_500: {
    label: 'Agency',
    badge: 'Best value',
    blurb: 'For teams and heavy call volume.',
  },
};

const PACK_ORDER = ['starter_60', 'pro_180', 'agency_500'];

function bdt(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function perMinute(pack) {
  const minutes = Math.max(1, Number(pack?.baseMinutes) || 0);
  return Number(pack?.priceBdt || 0) / minutes;
}

function savingsPercent(packId, packs) {
  if (packId === PACK_ORDER[0]) return 0;
  const starter = perMinute(packs[PACK_ORDER[0]]);
  const pack = perMinute(packs[packId]);
  if (!starter || !pack) return 0;
  return Math.max(0, Math.round((1 - pack / starter) * 100));
}

function packFeatures(packId, pack, packs) {
  const features = [`${pack.baseMinutes} translation minutes`];
  const saving = savingsPercent(packId, packs);
  if (saving > 0) features.push(`${saving}% cheaper per minute`);
  if (packId !== PACK_ORDER[0]) features.push('Priority translation');
  return features;
}

function packCard(packId, packs) {
  const pack = packs[packId];
  const meta = PACK_META[packId];
  if (!pack || !meta) return '';
  const featured = packId === 'pro_180';
  return `<article class="card plan${featured ? ' plan--featured' : ''}">
    ${meta.badge ? `<span class="plan__badge">${esc(meta.badge)}</span>` : ''}
    <h3>${esc(meta.label)}</h3>
    <p class="plan__price"><strong>৳${bdt(pack.priceBdt)}</strong><span>· $${esc(pack.priceUsdt)}</span></p>
    <p class="muted">${esc(meta.blurb)}</p>
    <ul class="plan__features">
      ${packFeatures(packId, pack, packs).map((item) => `<li>${esc(item)}</li>`).join('')}
    </ul>
    <a class="btn ${featured ? 'btn--primary' : 'btn--ghost'}" href="/#access">Get ${pack.baseMinutes} minutes</a>
  </article>`;
}

function bnPackSummary(packs) {
  return PACK_ORDER.map((id) => {
    const pack = packs[id];
    if (!pack) return '';
    return `${pack.baseMinutes} মিনিট ৳${bdt(pack.priceBdt)}`;
  })
    .filter(Boolean)
    .join(', ');
}

export function renderPricingPage({
  origin = '',
  assetVersion = '',
  packs = OFFICIAL_PACKS,
} = {}) {
  const brandHref = `/site/brand.css${assetVersion ? `?v=${esc(assetVersion)}` : ''}`;
  const logoHref = `/site/logo.svg${assetVersion ? `?v=${esc(assetVersion)}` : ''}`;
  const packIds = PACK_ORDER;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Pricing · Livocal</title>
<meta name="description" content="Livocal pricing: free messaging and same-language calls, Premium at $5/month, and prepaid translation minute packs.">
<meta name="theme-color" content="#04070d">
<link rel="canonical" href="${esc(origin)}/pricing">
<link rel="stylesheet" href="${brandHref}">
</head>
<body class="pub pricing-page">
<a class="skip" href="#main">Skip to content</a>

<header class="pub-head">
  <div class="pub-head__in">
    <a class="pub-brand" href="/" aria-label="Livocal">
      <img src="${logoHref}" alt="" width="30" height="30">
      <span>Li<em>vocal</em></span>
    </a>
    <nav class="pub-nav" aria-label="Primary">
      <a href="/#features">Features</a>
      <a href="/#how">How it works</a>
      <a href="/pricing" aria-current="page">Pricing</a>
      <a class="btn btn--primary btn--sm" href="/#access">Get the app</a>
    </nav>
  </div>
</header>

<main id="main" class="pub-main">
  <section class="pub-hero">
    <span class="eyebrow">Pricing</span>
    <h1>Pay only when you translate.</h1>
    <p>Messaging, booking and same-language voice calls are free. Translated calls use prepaid minutes, so you never pay for a conversation you did not need translated.</p>
  </section>

  <section aria-labelledby="plans-title">
    <h2 class="section-title" id="plans-title">Plans</h2>
    <p class="section-sub">Start free. Upgrade when you want priority translation and included minutes.</p>
    <div class="plan-grid">
      <article class="card plan">
        <span class="plan__badge">Available now</span>
        <h3>Free</h3>
        <p class="plan__price"><strong>$0</strong><span>forever</span></p>
        <p class="muted">Everything you need to talk to clients in the same language.</p>
        <ul class="plan__features">
          <li>Chat, booking and invoices</li>
          <li>Same-language voice calls</li>
          <li>AI proposals and summaries</li>
          <li>Buy translation minutes when needed</li>
        </ul>
        <a class="btn btn--ghost" href="/#access">Get started</a>
      </article>
      <article class="card plan plan--featured">
        <span class="plan__badge">Coming soon</span>
        <h3>Premium</h3>
        <p class="plan__price"><strong>$5</strong><span>per month</span></p>
        <p class="muted">For regular cross-language client calls.</p>
        <ul class="plan__features">
          <li>30 voice minutes every month</li>
          <li>Priority translation</li>
          <li>Everything in Free</li>
          <li>Cancel anytime</li>
        </ul>
        <a class="btn btn--primary" href="/#access">Join the waitlist</a>
      </article>
    </div>
  </section>

  <section aria-labelledby="packs-title">
    <h2 class="section-title" id="packs-title">Translation minute packs</h2>
    <p class="section-sub">Prepaid minutes that never expire while balances stay active. One minute is one minute of translated speech, whichever languages are spoken.</p>
    <div class="plan-grid">
      ${packIds.map((id) => packCard(id, packs)).join('')}
    </div>
  </section>

  <section aria-labelledby="faq-title">
    <h2 class="section-title" id="faq-title">Good to know</h2>
    <div class="card">
      <h3>How minutes are counted</h3>
      <p>Only translated calls use minutes. A Bangla-to-Bangla call, a chat message or a text translation is free. Minutes are counted per minute of connected translated speech.</p>
      <h3 style="margin-top:16px">How to pay</h3>
      <p>Google Play Billing where available, or bKash, Nagad, Binance Pay and USDT through the app. Manual payments are verified by our team before minutes are credited. Manual payment refunds are available within 7 days; blockchain network fees are not refundable.</p>
      <h3 style="margin-top:16px">What you get on a new account</h3>
      <p>New accounts receive a 14-day trial with 20 translation minutes. When the trial ends, same-language calls and messaging still work with no payment.</p>
      <h3 style="margin-top:16px">Need more than 500 minutes?</h3>
      <p>Email <a href="mailto:support@livocal.app">support@livocal.app</a> and we will arrange an agency balance.</p>
    </div>
  </section>

  <section aria-labelledby="bn-title">
    <h2 class="section-title" id="bn-title">বাংলায় সংক্ষেপে</h2>
    <div class="card">
      <p>একই ভাষার কল ও মেসেজ সবসময় ফ্রি। ভিন্ন ভাষার অনুবাদ কলের জন্য মিনিট লাগে — ${bnPackSummary(packs)}। Google Play, bKash, Nagad, Binance Pay বা USDT দিয়ে পেমেন্ট করা যায়। নতুন অ্যাকাউন্টে ১৪ দিনের ট্রায়ালে ২০ মিনিট ফ্রি।</p>
    </div>
  </section>

  <section class="pub-hero" style="padding-bottom:0">
    <h2>Ready to call without the language barrier?</h2>
    <p>Install Livocal, share a link, and your client joins from any browser.</p>
    <p style="margin-top:18px"><a class="btn btn--primary" href="/#access">Get Livocal</a></p>
  </section>
</main>

<footer class="pub-foot">
  <div class="pub-foot__in">
    <span>© ${new Date().getFullYear()} Livocal</span>
    <nav class="pub-foot__links" aria-label="Footer">
      <a href="/privacy-policy">Privacy Policy</a>
      <a href="/terms-of-service">Terms of Service</a>
      <a href="/delete-account">Delete account</a>
      <a href="mailto:support@livocal.app">Support</a>
    </nav>
  </div>
</footer>
</body>
</html>`;
}
