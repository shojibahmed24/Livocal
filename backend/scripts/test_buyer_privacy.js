import assert from 'node:assert/strict';
import fs from 'node:fs';

const serverSource = fs.readFileSync(
  new URL('../server.js', import.meta.url),
  'utf8'
);
const activitySource = fs.readFileSync(
  new URL('../services/buyer/activity.js', import.meta.url),
  'utf8'
);
const start = activitySource.indexOf('async function claimBuyerBookings(');
const end = activitySource.indexOf('async function listSavedFreelancers', start);
assert.ok(start > 0 && end > start, 'claimBuyerBookings block found');
const claimBlock = activitySource.slice(start, end);
assert.ok(
  claimBlock.includes('buyerPhoneHash') &&
    !claimBlock.includes('guestEmail') &&
    !/profile\.email/.test(claimBlock),
  'buyer booking claims use verified phone hash only, never unverified email'
);
assert.ok(
  claimBlock.includes("where('buyerPhoneHash', '==', profile.phoneHash)"),
  'booking claim query is scoped to verified phone hash'
);
assert.ok(
  serverSource.includes('createBuyerActivityService({ getFirestore: () => firestoreDb })'),
  'server wires buyer activity service to Firestore'
);
const buyerRoutesSource = fs.readFileSync(
  new URL('../routes/buyer.js', import.meta.url),
  'utf8'
);
const routeSource =
  serverSource + '\n' + buyerRoutesSource.replace(/^  /gm, '');
assert.match(serverSource, /registerBuyerRoutes\(app,/);
// Every buyer booking mutation route must enforce buyerUid ownership.
for (const route of [
  "app.get('/buyer/bookings/:id'",
  "app.post('/buyer/bookings/:id/cancel'",
  "app.post(\n  '/buyer/bookings/:id/reschedule'",
]) {
  const idx = routeSource.indexOf(route.replace(/\n/g, '\r\n')) >= 0
    ? routeSource.indexOf(route.replace(/\n/g, '\r\n'))
    : routeSource.indexOf(route);
  assert.ok(idx > 0, `route found: ${route.split("'")[1]}`);
  const block = routeSource.slice(idx, idx + 3200);
  assert.ok(
    block.includes('booking.buyerUid !== req.buyerProfile.uid'),
    `ownership enforced: ${route.split("'")[1]}`
  );
}

console.log('buyer privacy checks passed');
