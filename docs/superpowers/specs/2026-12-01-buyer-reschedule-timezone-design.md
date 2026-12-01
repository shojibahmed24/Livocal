# Buyer Reschedule Request + Timezone Display — Design

Date: 2026-12-01
Status: Implemented (buyer request, host approve/decline, buyer timezone).
Repo: `C:\dev\livocal-freelancer`
Branch: `feat/buyer-reschedule` (from `feat/freelancer`)

## Intent

Let a buyer ask for a new booking time from the web portal, let the host
approve or decline it in the app, and show every buyer-facing booking time in
the buyer's own timezone instead of UTC.

## Goals

- Buyer booking detail gets a "Request new time" form (date + time + note).
- The request does not move the booking by itself; it is stored on the booking
  and shown as pending to both sides.
- Host sees the pending request in the app's booking inbox and can approve
  (applies the requested time, confirms) or decline.
- Buyer gets an in-app notification when the host approves or declines.
- Every date/time rendered in the buyer portal uses the buyer profile timezone
  (`Asia/Dhaka` fallback) with a short timezone label.

## Non-goals

- Auto-approval, recurring reschedules, or counter-offers.
- Timezone conversion for the host app; the host still sees device-local time.
- Email/SMS notifications.

## Data model (booking document)

```
rescheduleStatus: 'pending' | 'approved' | 'declined' | absent
requestedStartAt: ISO string
requestedEndAt: ISO string
rescheduleNote: string (max 300)
rescheduleRequestedAt: ISO string
rescheduleRequestedBy: 'buyer'
rescheduleResolvedAt: ISO string
rescheduleResolvedBy: 'host'
```

`startAt`/`endAt` stay unchanged until the host approves.

## Flow

1. Buyer opens `/buyer/bookings/:id`, picks a date/time in their timezone and
   submits `POST /buyer/bookings/:id/reschedule` with CSRF.
2. Server converts the wall time to UTC using the buyer timezone, checks:
   own booking, not cancelled, future, same duration, no overlap with the
   host's other active bookings, no pending request. Stores the request.
3. Host app shows the request on the booking tile. Approve sets
   `startAt/endAt` to the requested values, `status=confirmed`, clears the
   request; decline clears the request and records `rescheduleStatus=declined`.
4. Host app calls `/api/buyer/booking-status` with `rescheduled` or
   `reschedule_declined`; the relay creates an in-app buyer notification.

## Server routes

- `POST /buyer/bookings/:id/reschedule` (buyer session + CSRF)
- `POST /buyer/bookings/:id/reschedule/cancel` (buyer session + CSRF)
- `POST /api/buyer/booking-status` accepts two new statuses.

## Timezone

- New helper `backend/services/buyer/timezone.js`:
  `zonedWallTimeToUtc(date, time, timeZone)` converts a `YYYY-MM-DD` +
  `HH:mm` wall time in an IANA zone to a UTC `Date` using `Intl` offsets.
- `fmtDate(value, lang, tz)` uses the profile timezone and
  `timeZoneName: 'short'`; invalid zones fall back to `Asia/Dhaka`.
- All buyer render functions pass `buyer?.timezone`.

## Security

- Ownership check and CSRF on both buyer routes.
- Host-only notification endpoint already checks `hostUid`.
- No raw phone/PII in notifications; only host display name.
- Rate-limit the reschedule route per buyer session (reuse the booking limiter
  or a small per-user limiter).

## Tests

- `backend/scripts/test_buyer_reschedule.js`: timezone conversion (Dhaka,
  New York DST), validation (past, cancelled, overlap, duration), request
  payload shape.
- Extend `test:buyer` or add `test:reschedule`.
- App: `Booking.fromMap` parses request fields; `hasPendingReschedule`.
- `flutter analyze` + `flutter test`.

## Rollout

Deploy backend and app together. Existing bookings without the new fields
behave exactly as before; no migration needed. Buyers with no timezone keep
`Asia/Dhaka`, which matches the current audience.
