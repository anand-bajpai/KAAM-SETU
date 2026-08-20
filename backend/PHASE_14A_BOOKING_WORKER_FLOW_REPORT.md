# PHASE 14A — Booking & Worker Flow Verification

Scope: verify and fix the existing customer → booking → worker workflow
(creation, status transitions, worker access, acceptance, start/complete,
notifications, authorization) in the existing KaamSetu repository. No new
features, statuses, matching logic, or infrastructure were introduced.

## Environment

This sandbox has no running MongoDB or Redis instance and no `.env` file.
Per the safety rules for this phase, any check that genuinely requires
that infrastructure is marked **BLOCKED** below rather than faked. All
`.env`/`.env.*` files, credentials, and other secrets were left untouched
and were never read, printed, or copied.

## Files changed

- `backend/src/controllers/booking.controller.js` — see "Bugs found and
  fixed" below. No API contracts, status names, or route paths changed.
- `backend/src/controllers/__tests__/booking.controller.unit.test.js`
  (new) — unit tests for `booking.controller.js`, which previously had
  no test coverage at all.
- `backend/PHASE_14A_BOOKING_WORKER_FLOW_REPORT.md` (new, this file).

No other file was modified. `.env`, `.env.example`, and all
credential/secret configuration were not touched.

## Functionality verified (inspection)

1. **Booking statuses** (`models/Booking.js`):
   `pending → accepted → in_progress → completed`, plus
   `pending → rejected` and `pending/accepted → cancelled`. Unchanged.
2. **Booking creation** (`createBooking`): authenticated user only
   (`authorize("user")`); server validates required fields, that
   `scheduledDate`/`scheduledFor` is a real future date, and — when an
   explicit `workerId` is supplied — re-validates the worker
   server-side (active, approved, available, correct category, correct
   city) rather than trusting the client. `req.user._id` from the
   session is always the booking's `user`, never taken from the body.
   Auto-match (no `workerId`) picks the best eligible worker by rating
   then completed-job count, and 404s cleanly if none are eligible.
3. **Worker access** (`loadBookingForWorker` helper used by
   accept/reject/start/complete): 404 if the booking doesn't exist,
   403 if the caller is neither the assigned worker nor
   admin/super_admin.
4. **Worker acceptance** (`acceptBooking`): only from `pending`;
   re-checks the worker's *current* `verificationStatus` (not just at
   booking-creation time), so a worker suspended after the booking was
   created can no longer accept.
5. **Start/complete** (`startBooking`, `completeBooking`): only
   `accepted → in_progress` and `in_progress → completed`; `completedAt`
   is set server-side and the worker's `completedJobs` counter is
   incremented on completion.
6. **Notifications**: every status-changing action calls the existing
   `services/notification.service.js#sendNotification` (persists a
   `Notification` doc, then hands the Socket.IO emit to
   `queueService.queueNotificationEmit`, which degrades to an inline,
   fire-and-forget no-op with no `REDIS_URL` — never blocking or
   failing the HTTP response). No second notification system was
   introduced.
7. **Socket.IO** (`sockets/index.js`): JWT-authenticated connections
   only; each socket is joined server-side into `user:<id>` and, for
   workers, `worker:<id>` rooms — clients cannot request arbitrary
   rooms or emit state-changing events. Unchanged, and already correct.
8. **Authorization / IDOR**: `getBookingById` returns 404 (not 403) to
   a user/worker who isn't party to a booking, so the endpoint can't be
   used to enumerate booking IDs; admins are scoped to
   `managedCities`; super_admin is unrestricted. `cancelBooking` scopes
   its lookup by `{ _id, user: req.user._id }` so a customer can never
   even see, let alone cancel, someone else's booking (404, no leak).
   All of this was already correctly implemented and required no fix.
9. **Existing tests**: there were **no existing tests** for
   `booking.controller.js` or `worker.controller.js` prior to this
   phase (confirmed via `npm test`'s file glob and a repo-wide search).

## Bug found and fixed

**Race condition / duplicate-transition risk in booking status changes.**

`acceptBooking`, `rejectBooking`, `startBooking`, `completeBooking`, and
`cancelBooking` all used a read-then-write pattern: load the booking,
check `booking.status` in application code, then call `booking.save()`.
Two requests for the *same* booking arriving close together (a
double-click, a retried request, or an admin and the assigned worker
both acting near-simultaneously) could both pass the status check
before either write landed, resulting in:

- both requests succeeding with `200 OK`,
- two separate "booking accepted/started/completed" notifications
  firing for what should be a single transition,
- no real enforcement of "only one transition wins" at the database
  layer — the check-then-write gap was a genuine TOCTOU race.

**Fix:** all five transitions now use a single atomic conditional
update — `Booking.findOneAndUpdate({ _id, status: <expected-from> },
{ $set: {...} }, { new: true })` — instead of `.save()`. Only the
request whose write actually matches the expected `status` in MongoDB
gets a non-null document back; any other concurrent/duplicate request
gets `null` and a normal `400 Cannot <action> a booking in '<current
status>' state` response, with no duplicate notification. Response
shape, status codes for the ordinary (non-racing) cases, and API
contracts are all unchanged — this is purely a concurrency-safety fix
at the DB-write layer, per Step 5 and Step 11's "use safe atomic
database logic if required" / "smallest possible change" guidance.

No other bug was found. Authorization, IDOR handling, validation, and
the notification/Socket.IO wiring were already correct and were left
untouched.

## Tests run

`npm test` (existing suite, `node --test`, no DB/Redis required by any
of these files):

- **Before changes:** 258 / 258 passing.
- **After changes:** 288 / 288 passing (258 pre-existing + 30 new).
- Zero existing tests were modified, weakened, or removed.

`npm run test:integration` (`src/__integration_tests__/redisRealInfra.integration.test.js`)
was **not run** — it requires a real Redis instance, which is not
available in this sandbox. Marked **BLOCKED** below rather than faked.

### New tests added (`booking.controller.unit.test.js`, 30 tests)

Mocked at the Mongoose-model level (`t.mock.method(Booking/User/
Notification, ...)`, following the exact pattern already used in
`services/__tests__/notification.service.unit.test.js`), since this
sandbox has no live MongoDB. Covers:

- Booking creation: missing fields, past `scheduledDate`, malformed
  `workerId`, an explicit worker that isn't approved / doesn't serve
  the city, success with an explicit worker, success with auto-match,
  auto-match with zero eligible workers.
- Worker access: unassigned worker gets 403, unknown booking gets 404.
- Worker acceptance: wrong-state rejection, lapsed verification
  rejection, success, admin-on-behalf-of-worker success, and the
  **duplicate/simultaneous acceptance race** (only the first of two
  concurrent accept calls succeeds — regression test for the fix
  above).
- Status transitions: reject (wrong state + success), start (wrong
  state + success + wrong-worker 403), complete (wrong state + success
  + `completedAt`/`completedJobs` side effects).
- Authorization/IDOR: cancel scoped to the owning customer (404 for
  someone else's booking), cancel-state guard; `getBookingById` 404
  for a non-owning user, 404 for a non-assigned worker, 403 for an
  admin outside their managed city, 200 for the actual owner, and 400
  for a malformed booking id (never reaching the DB).

## Remaining blockers

- **Notifications (live delivery) / Socket.IO integration test**:
  functionally verified by code inspection and by the mocked unit
  tests above (correct event names, correct rooms, correct payload
  shape, DB-write-then-notify ordering). End-to-end delivery over a
  real Socket.IO connection and the Redis-backed integration test
  (`test:integration`) could not be run — **BLOCKED**, no Redis
  available in this sandbox.
- **Live database (MongoDB) end-to-end run**: no MongoDB instance is
  available in this sandbox, so the flow could not be exercised
  against a real database (e.g. confirming the compound indexes or a
  truly concurrent two-process race against real Mongo). All logic was
  verified via mocked unit tests instead — **BLOCKED** for a live-DB
  run specifically.
- **Frontend integration**: reviewed by inspection only (no dev server
  running in this sandbox to click through the UI). The customer
  create → confirmation → my-bookings flow and the worker
  dashboard → accept → start → complete flow both call the exact
  existing API contracts correctly; no integration bugs were found and
  no frontend files were modified.

No secrets, `.env` values, tokens, or credentials were read, logged, or
included anywhere in this report or in the code changes above.
