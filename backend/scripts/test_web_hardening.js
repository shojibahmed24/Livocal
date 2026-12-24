import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderBookingPage, bookingIcs } from '../pages/booking_page.js';
import { renderRoomPage } from '../pages/room_page.js';
import { safeBuyerNext } from '../services/http/safe_redirect.js';

process.env.ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || 'test-admin-session-secret-for-web-hardening';
const { setCsrfCookie, ADMIN_CSRF_COOKIE } = await import(
  '../services/admin/session.js'
);

const malicious = '</script><script>alert(1)</script>\u2028\u2029';
const booking = renderBookingPage({
  profile: { displayName: `Host ${malicious}`, published: true },
  days: [],
  username: `slug${malicious}`,
  nonce: 'test-nonce',
});
assert.ok(booking.includes('nonce="test-nonce"'), 'booking scripts carry CSP nonce');
const scriptBlocks = (html) =>
  Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi), (m) => m[1]);
const bookingScripts = scriptBlocks(booking).join('\n');
assert.ok(
  !booking.includes('</script><script>alert(1)</script>'),
  'booking inline script values cannot break out of script context'
);
assert.ok(!bookingScripts.includes('\u2028'), 'booking escapes U+2028 in scripts');
assert.ok(!bookingScripts.includes('\u2029'), 'booking escapes U+2029 in scripts');
assert.ok(bookingScripts.includes('\\u003c/script>'), 'booking encodes < as unicode escape');

const room = renderRoomPage({
  role: 'guest',
  roomId: `room${malicious}`,
  token: `tok${malicious}`,
  peerName: `Peer ${malicious}`,
  guestUrl: '',
  lang: 'en',
  nonce: 'room-nonce',
});
const roomScripts = scriptBlocks(room).join('\n');
assert.ok(
  !room.includes('</script><script>alert(1)</script>'),
  'room inline script values cannot break out of script context'
);
assert.ok(!roomScripts.includes('\u2028'), 'room escapes U+2028 in scripts');
assert.ok(!roomScripts.includes('\u2029'), 'room escapes U+2029 in scripts');

const serverSource = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const bookingRoutesSource = fs.readFileSync(
  new URL('../routes/public_booking.js', import.meta.url),
  'utf8'
);
const bookRouteStart = bookingRoutesSource.indexOf("app.get('/book/:slug'");
const bookRouteEnd = bookingRoutesSource.indexOf(
  "app.get('/book/:slug/:bookingId.ics'",
  bookRouteStart
);
assert.ok(bookRouteStart > 0 && bookRouteEnd > bookRouteStart);
const bookRoute = bookingRoutesSource.slice(bookRouteStart, bookRouteEnd);
assert.match(bookRoute, /setNonceCsp\(res\)/, '/book/:slug sets nonce CSP');
assert.match(bookRoute, /nonce:\s*res\.locals\.cspNonce/, '/book/:slug passes CSP nonce');

const publicTokenPagesSource = fs.readFileSync(
  new URL('../routes/public_token_pages.js', import.meta.url),
  'utf8'
);
for (const [label, startMarker, endMarker, pageFile] of [
  ['invoice', "app.get('/i/:token'", "app.get('/pr/:token'", '../pages/invoice_page.js'],
  ['proposal', "app.get('/pr/:token'", null, '../pages/proposal_page.js'],
]) {
  const start = publicTokenPagesSource.indexOf(startMarker);
  const end = endMarker
    ? publicTokenPagesSource.indexOf(endMarker, start + 1)
    : publicTokenPagesSource.length;
  assert.ok(start > 0 && end > start, `${label} route found`);
  const route = publicTokenPagesSource.slice(start, end);
  const pageSource = fs.readFileSync(new URL(pageFile, import.meta.url), 'utf8');
  assert.ok(
    !route.includes('onclick="window.print()"') &&
      !pageSource.includes('onclick="window.print()"'),
    `${label} has no CSP-blocked inline onclick print handler`
  );
  assert.match(route, /setNonceCsp\(res\)/, `${label} uses nonce CSP for its print script`);
  assert.match(
    pageSource,
    /<script nonce="\$\{esc\(nonce\)\}">/,
    `${label} print script carries nonce`
  );
  assert.match(
    route,
    /Cache-Control',\s*'private, no-store'/,
    `${label} tokenized page is private and not cached`
  );
  assert.ok(
    !route.includes('Cache-Control\', \'public, max-age=60'),
    `${label} must not be publicly cached`
  );
}

assert.equal(safeBuyerNext('/buyer/bookings?tab=upcoming'), '/buyer/bookings?tab=upcoming');
for (const bad of [
  '',
  'https://evil.example/',
  '//evil.example/path',
  '/\\evil.example',
  '/\\\\evil.example',
  '/%5Cevil.example',
  '/%5cevil.example',
  '/buyer\r\nLocation: https://evil.example',
  '/api/admin',
  '/admin',
]) {
  assert.equal(safeBuyerNext(bad), '/buyer', `unsafe next rejected: ${JSON.stringify(bad)}`);
}

const cookieHeaders = {};
setCsrfCookie(
  { headers: {} },
  { setHeader: (name, value) => { cookieHeaders[name] = value; } },
  'csrf-test-token'
);
const csrfSetCookie = String(cookieHeaders['Set-Cookie'] || '');
assert.ok(csrfSetCookie.startsWith(`${ADMIN_CSRF_COOKIE}=csrf-test-token;`));
assert.match(csrfSetCookie, /Path=\/;/, 'CSRF cookie is readable for /api/admin requests');
assert.match(csrfSetCookie, /SameSite=Strict/);

const authAdminStart = serverSource.indexOf('const authenticateAdmin =');
const authAdminEnd = serverSource.indexOf('const authenticateUserOrAdmin =', authAdminStart);
assert.ok(authAdminStart > 0 && authAdminEnd > authAdminStart);
const authAdminBlock = serverSource.slice(authAdminStart, authAdminEnd);
assert.match(
  authAdminBlock,
  /if \(!requireAdminCsrf\(req, res\)\) return;/,
  'cookie-authenticated admin mutations require CSRF token'
);
assert.match(
  serverSource,
  /createAdminRequestAuth\(\{ getFirestore: \(\) => firestoreDb \}\)/,
  'server wires admin request auth helpers'
);
const requestAuthSource = fs.readFileSync(
  new URL('../services/admin/request_auth.js', import.meta.url),
  'utf8'
);
assert.match(
  requestAuthSource,
  /function requireAdminCsrf\(req, res\)[\s\S]{0,500}verifyCsrf\(req, submitted\)/,
  'admin CSRF middleware validates double-submit token'
);
const adminUiSource = fs.readFileSync(
  new URL('../routes/admin_ui.js', import.meta.url),
  'utf8'
);
const logoutStart = adminUiSource.indexOf("app.post('/admin/logout'");
const logoutEnd = adminUiSource.indexOf("app.get('/admin/security'", logoutStart);
assert.ok(logoutStart > 0 && logoutEnd > logoutStart);
assert.match(
  adminUiSource.slice(logoutStart, logoutEnd),
  /requireAdminCsrf\(req, res\)/,
  'admin logout requires CSRF'
);

const adminJs = fs.readFileSync(
  new URL('../public/admin/admin.js', import.meta.url),
  'utf8'
);
assert.ok(adminJs.includes('livocal_admin_csrf'), 'admin UI reads CSRF cookie');
assert.ok(adminJs.includes('x-csrf-token'), 'admin UI sends CSRF header');
const postMethods = adminJs.match(/method:\s*'POST'/g) || [];
assert.ok(postMethods.length >= 9, 'expected admin POST fetches');
let cursor = 0;
for (let i = 0; i < postMethods.length; i += 1) {
  const idx = adminJs.indexOf("method: 'POST'", cursor);
  assert.ok(idx >= 0, 'POST fetch location found');
  const window = adminJs.slice(idx, idx + 260);
  assert.ok(
    /csrf/i.test(window),
    `admin POST fetch at offset ${idx} sends CSRF token`
  );
  cursor = idx + postMethods[i].length;
}

// ICS fields must be escaped so commas/semicolons/newlines cannot inject
// additional calendar properties (B25/W21).
const ics = bookingIcs({
  booking: {
    id: 'booking-1',
    startAt: '2026-12-24T10:00:00.000Z',
    endAt: '2026-12-24T11:00:00.000Z',
    guestName: 'Guest; DROP\r\nATTENDEE:mailto:evil@example.com',
    note: 'Hello, world\\n; test',
  },
  hostName: 'Host, Inc; Evil',
  hostEmail: 'host@example.com\r\nATTENDEE:mailto:evil@example.com',
});
assert.ok(ics.includes('SUMMARY:Call with Host\\, Inc\\; Evil'));
assert.ok(ics.includes('\\r\\nATTENDEE') || ics.includes('\\nATTENDEE'));
assert.ok(ics.includes('Hello\\, world\\\\n\\; test'));
assert.ok(!ics.includes('\r\nATTENDEE:'), 'guest input cannot inject an ATTENDEE line');
assert.ok(!ics.includes('\r\nORGANIZER:mailto:host@example.comATTENDEE'));

console.log('web hardening checks passed');
