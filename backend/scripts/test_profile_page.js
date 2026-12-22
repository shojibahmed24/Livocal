import assert from 'node:assert/strict';
import { renderProfilePage } from '../pages/profile_page.js';

const html = renderProfilePage({
  profile: {
    displayName: '<script>alert(1)</script>',
    headline: 'Flutter developer',
    bio: 'I build mobile products.',
    published: true,
    avatarUrl: 'https://example.com/avatar.jpg',
    coverUrl: 'https://example.com/cover.jpg',
    skills: ['Flutter', 'Dart'],
    languages: ['en', 'bn'],
    rate: { amount: 25, currency: 'USD', basis: 'hour' },
    services: [{ title: 'App build', from: '100' }],
    portfolio: [{ label: 'App', url: 'https://example.com' }],
    caseStudies: [],
    experience: [{ role: 'Developer', company: 'Livocal' }],
    education: [],
    certifications: [],
    faq: [{ question: 'How?', answer: 'Message me.' }],
    sectionOrder: ['about', 'services', 'work', 'faq', 'reviews'],
    ratingAvg: 4.9,
    ratingCount: 12,
    projectsDone: 20,
    responseTime: '2h',
  },
  username: 'prithibi',
  days: [
    {
      label: 'Monday',
      slots: [{ start: '10:00', end: '12:00' }],
    },
  ],
  reviews: [{ rating: 5, comment: 'Great work', name: 'Client' }],
  origin: 'https://livocal.app',
  nonce: 'test-nonce',
});

assert.ok(html.includes('hero-copy'), 'hero markup must render');
assert.ok(html.includes('Book a call'), 'booking CTA must render');
assert.ok(html.includes('Call in browser'), 'browser call CTA must render');
assert.ok(html.includes('mobile-cta'), 'mobile sticky CTA must render');
assert.ok(html.includes('section-kicker'), 'section kickers must render');
assert.ok(html.includes('rating-summary'), 'rating summary must render');
assert.ok(html.includes('ProfilePage'), 'ProfilePage JSON-LD must render');
assert.ok(html.includes('/site/profile.css'), 'profile CSS must be linked');
assert.ok(html.includes('nonce="test-nonce"'), 'inline scripts must carry the CSP nonce');
assert.ok(html.includes('aggregateRating'), 'rating JSON-LD must render');
assert.ok(html.includes('&lt;script&gt;'), 'profile name must be HTML-escaped');
assert.ok(!html.includes('<script>alert(1)</script>'), 'raw script must not render');
assert.ok(!html.includes('phoneNumber'), 'contact PII must not render');
assert.ok(!html.includes('Verified</span>'), 'ratings alone must not claim verification');

const aboutAt = html.indexOf('section-kicker">Introduction');
const servicesAt = html.indexOf('section-kicker">What I offer');
assert.ok(aboutAt > -1 && servicesAt > aboutAt, 'section order must be respected');

console.log('profile page checks passed');
