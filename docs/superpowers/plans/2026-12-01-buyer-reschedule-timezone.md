# Buyer Reschedule + Timezone — Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Buyer can request a new booking time from the portal; the host approves/declines in the app; buyer times render in the buyer's timezone.

**Architecture:** The relay stores a reschedule request on the booking document; the host app applies or clears it and notifies the buyer through the existing booking-status endpoint. Timezone formatting uses a small `Intl`-based helper on the server and the buyer profile timezone.

**Tech Stack:** Node/Express + firebase-admin; Flutter + Isar + Riverpod.

**Spec:** `docs/superpowers/specs/2026-12-01-buyer-reschedule-timezone-design.md`

## Global Constraints

- Do not change `startAt`/`endAt` until the host approves.
- Buyer timezone fallback is `Asia/Dhaka`.
- All buyer POSTs keep CSRF and ownership checks.
- Host notifications are in-app only.
- Existing bookings without request fields behave as before.

## Review Focus

- A buyer must not reschedule someone else's booking or a cancelled/past one.
- A request must not overlap the host's other active bookings.
- Timezone conversion must be correct across DST and never throw on bad input.
- Host approve/decline must be idempotent and clear the request.
- Notifications must be deduped and contain no PII.

---

### Task 1: Timezone helper

**Files:** create `backend/services/buyer/timezone.js`, `backend/scripts/test_buyer_reschedule.js`, add `test:reschedule` script.

- [ ] Test `zonedWallTimeToUtc('2026-12-01','10:30','Asia/Dhaka')` → 04:30 UTC; `America/New_York` summer/winter offsets; invalid zone → null; malformed date → null.
- [ ] Run test (fail), implement with `Intl.DateTimeFormat` offset calculation, run pass.
- [ ] Commit.

### Task 2: Reschedule validation

**Files:** create `backend/services/buyer/reschedule.js`, extend the test script.

- [ ] Test `validateReschedule({ booking, requestedStartAt, requestedEndAt, now, conflicts })` rejects cancelled, past, wrong duration, overlap; accepts a valid future slot.
- [ ] Implement pure validator returning `{ ok, reason }`.
- [ ] Commit.

### Task 3: Buyer portal routes + UI + i18n

**Files:** modify `backend/server.js`, `backend/pages/buyer_pages.js`, `backend/services/buyer/i18n.js`.

- [ ] Add the two POST routes with CSRF/ownership/limits; convert using the profile timezone; store request fields; redirect flags.
- [ ] `renderBookingDetail`: pending request box with cancel; otherwise date/time/note form with a timezone hint.
- [ ] `renderBookings`: pending reschedule line.
- [ ] `fmtDate` takes `tz`; all render functions pass `buyer?.timezone`.
- [ ] Add i18n keys for 7 languages.
- [ ] Extend `/api/buyer/booking-status` for `rescheduled` / `reschedule_declined` and notification keys.
- [ ] `node --check`; run backend tests.

### Task 4: Host app model + service

**Files:** modify `lib/features/freelancer/models/booking.dart`, regenerate `booking.g.dart`, modify `lib/features/freelancer/services/booking_service.dart`.

- [ ] Add nullable request fields + `hasPendingReschedule`; `fromMap`/`toMap`.
- [ ] Run `dart run build_runner build --delete-conflicting-outputs`.
- [ ] `pull` compares request fields; `approveReschedule` applies the time; `declineReschedule` clears; both notify the buyer.
- [ ] Add a `Booking` parse test.

### Task 5: Host app UI + i18n

**Files:** modify `lib/features/freelancer/widgets/booking_tile.dart`, `lib/features/freelancer/views/bookings_screen.dart`, `lib/shared/utils/app_localizations.dart`.

- [ ] Show a highlighted request box with requested time + note + Approve/Decline.
- [ ] Wire callbacks in the screen.
- [ ] Add 3 keys to all 7 locales.

### Task 6: Verification

- [ ] `node --check` changed backend files; `npm --prefix backend run test:buyer`; new reschedule tests.
- [ ] `flutter analyze`; `flutter test`.
- [ ] Commit + push.
