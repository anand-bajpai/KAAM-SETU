# Phase 16 — Repository Audit, Verified Remediation, and Launch-Readiness Status

Scope: the uploaded `KaamSetu.zip` at `HEAD` of its Git history. This report covers what was
verified by running code, what was fixed with reproducible evidence, and what remains open. It
does not claim the product is launch-ready.

## 1. Executive summary

| Area | Status |
|---|---|
| Backend unit tests | **PASS** — 377 / 377, 0 skipped |
| Backend integration tests (MongoDB test double + real Redis) | **PASS** — 42 / 42 run, 0 failed, 1 opt-in skip (see §4) |
| Frontend lint | **PASS** — 0 errors, 18 warnings (pre-existing, unchanged) |
| Frontend production build | **PASS** |
| Admin city-scope isolation | **FIXED** (P1), regression-tested |
| Booking lifecycle races (reassignment, admin cancel/assign) | **FIXED** (P1), regression-tested |
| OTP attempt cap under stale reads | **FIXED** (P1), regression-tested |
| Duplicate in-flight payment creation | **FIXED** (P0), regression-tested |
| Email / notification queue job IDs rejected by BullMQ | **FIXED** (P2 reliability), unit-tested and checked against real Redis |
| Access-token revocation after password reset / logout-all | **OPEN** (P1) |
| Concurrency guarantees on real MongoDB | **NOT VERIFIED** — see §4 |
| Live Razorpay, SMTP, Cloudinary, production data | **NOT TESTED** — no credentials used, by design |
| Credentials in the uploaded archive | **ACTION REQUIRED** — rotation needed (§7) |

The codebase is materially safer after this pass, but the three P1 fixes and the P0 fix are verified
against deterministic reproductions, not against real concurrent load on MongoDB. Launch should not
proceed until §8 items 1–3 are complete.

## 2. Architecture and role-permission notes

- Backend: Express + Mongoose, BullMQ/ioredis for queues, Socket.IO with Redis adapter, Razorpay,
  Cloudinary, SMTP. Entry point `backend/server.js`; routes mounted in `backend/src/routes/index.js`.
- Roles: `user`, `worker`, `admin` (city-scoped via `adminProfile.managedCities`, permission-gated via
  `adminProfile.permissions`), `super_admin` (unrestricted).
- `authorize()` admits `super_admin` for every role check. `requirePermission()` gates admin actions.
- City scoping is enforced in `utils/scope.js`. After this phase, request-supplied criteria are combined
  with scope through `applyCityScope()` (`$and`), never by merging.

## 3. Findings and status

| # | Sev | Finding | Location | Status |
|---|---|---|---|---|
| F1 | P1 | Admin could read other cities' bookings and workers via `?city=` (scope overwritten) | `booking.controller.js#listAllBookings`, `adminBooking.service.js#getAdminBookings`, `worker.controller.js#listWorkers` | Fixed |
| F2 | P1 | Admin booking search by ObjectId returned any booking platform-wide, with customer and worker PII populated | `adminBooking.service.js#buildSearchFilter` | Fixed |
| F3 | P1 | Stale worker could accept / reject / start / complete a booking after reassignment | `booking.controller.js` lifecycle handlers | Fixed |
| F4 | P1 | Admin cancel could overwrite a booking completed concurrently (lost update; can leave a paid job marked cancelled) | `adminBooking.service.js#cancelBookingAsAdmin` | Fixed |
| F5 | P1 | Admin reassignment could overwrite a concurrent status change | `adminBooking.service.js#assignWorkerToBooking` | Fixed |
| F6 | P1 | OTP attempt cap bypassable: stale read let guesses continue past 5 attempts | `auth.controller.js#verifyEmail` | Fixed |
| F7 | P0 | Two in-flight Payment documents (two gateway orders) could be created for one booking | `payment.controller.js#createPayment` | Fixed |
| F8 | P2 | Every queued email and notification failed (`Custom Id cannot contain :`) and fell back to inline send | `services/queueService.js` | Fixed |
| F9 | P1 | Access JWTs remain valid after password reset / change / logout-all; `render.yaml` sets 7-day lifetime while code defaults to 15 min | `middleware/auth.js`, `render.yaml` | **Open** |
| F10 | P2 | Webhook does not compare captured amount to stored amount | `payment.controller.js#razorpayWebhook` | Open — defense in depth; Razorpay binds the amount to the order |
| F11 | P2 | Cash-collect and verify use read-then-write; duplicate notifications and audit entries possible; commission remains idempotent | `payment.controller.js` | Open |
| F12 | P2 | Password-reset token can be redeemed twice in a race | `auth.controller.js#resetPassword` | Open |
| F13 | P2 | Registration returns 409 on duplicate email (account enumeration); non-string input to `trim()` yields 500 | `auth.controller.js#register` | Open |
| F14 | P2 | Admin cancellation does not notify the customer | `adminBooking.service.js` | Open |
| F15 | P2 | Payout cancel releases claimed payments in a second step; a crash between steps strands claims (repairable on retry) | `payout.service.js` | Open |
| F16 | Info | No refund flow exists; `refunded` status is unreachable | — | Not implemented |
| F17 | Info | Workers set the final booking price at completion with no customer confirmation | `booking.controller.js#completeBooking` | Business decision |
| F18 | Info | Admins may reassign `in_progress` jobs | `adminBooking.service.js` | Business decision |
| F19 | Info | Unverified email accounts can log in and transact (documented as deliberate) | `auth.controller.js#login` | Business decision |
| F20 | Info | `.env` files with live-looking credentials are inside the uploaded archive; not tracked by Git | repository root | Rotation required |
| F21 | Info | README and `.gitignore` reference `.env.example` files that do not exist; CI does not run frontend lint | docs, `.github/workflows/ci.yml` | Open |

## 4. Verification

### 4.1 Commands and results

```
cd backend && npm test                      # clean env (env -i)
  tests 377 · pass 377 · fail 0 · skipped 0

cd backend && REDIS_URL=redis://127.0.0.1:6379 \
  MONGO_TEST_URI=mongodb://127.0.0.1:27017/kaamsetu_test_<run> npm run test:integration
  tests 43 · pass 42 · fail 0 · skipped 1
  skipped: parallel OTP burst (requires real MongoDB, MONGO_CONCURRENCY_TESTS=1)

cd frontend && npm run lint                 # 0 errors, 18 warnings (unchanged)
cd frontend && npm run build                # passes
```

Integration environment: a local MongoDB-compatible server (FerretDB v1.24.2 on a PostgreSQL 16
backend) and Redis 7. **This is not production MongoDB.** The suites refuse to run unless the target
database name contains `test`, and they never read `MONGO_URI`.

### 4.2 Reproduction evidence (failing on original code, passing after fix)

| Suite | Original code | After fix |
|---|---|---|
| `adminCityScope` (10 tests) | 4 failed — leaks reproduced | 10 / 10 |
| `bookingStateRaces` (8 tests) | 6 failed — stale-worker complete moved `in_progress` → `completed`; admin cancel overwrote `completed` | 8 / 8 |
| `otpAttemptCap` stale-read test | failed — "stale read allowed a guess after the cap was exhausted" | passes |
| `paymentDuplicateGuard` (5 tests) | 2 failed — "a second in-flight payment was created for one booking" | 5 / 5 |
| `queueService` unit test | job-ID assertions updated to the corrected format (see §5) | 12 / 12 |

### 4.3 What is NOT verified

- **Concurrency on real MongoDB.** The local test double's conditional updates are not atomic under
  parallel writers: in a 25-way burst, all 25 conditional `$inc` updates were reported as applied on
  both its SQLite and PostgreSQL backends. Every fix in this phase is therefore validated by
  deterministic interleaving (stale snapshots), which proves the check-then-act gap is closed, but
  not by parallel load. The parallel OTP burst is kept as an opt-in test (`MONGO_CONCURRENCY_TESTS=1`).
  The payment lease and the booking conditional writes rely on single-document atomicity, which is a
  documented MongoDB guarantee, but it must be confirmed on a real replica set before launch.
- Razorpay test-mode checkout and webhook flows against live test credentials.
- SMTP delivery, Cloudinary upload/removal, Google sign-in against a real client ID.
- Socket.IO authenticated connections end-to-end with a browser client.
- Frontend journeys. No frontend source changed in this phase; no UI tests were added.

## 5. Changes made

| Change | Files | Why |
|---|---|---|
| `applyCityScope()` helper | `utils/scope.js` | Single correct way to combine scope and request criteria |
| Scoped booking and worker lists | `controllers/booking.controller.js`, `controllers/worker.controller.js`, `services/adminBooking.service.js` | F1, F2 |
| Worker transitions pinned to assigned worker; 409 on lost race with a precise reason | `controllers/booking.controller.js` | F3 |
| Admin assign/cancel as conditional writes; populated response shape preserved | `services/adminBooking.service.js` | F4, F5 |
| Atomic OTP attempt reservation; conditional OTP consumption | `controllers/auth.controller.js` | F6 |
| Per-booking payment lease, in-flight recheck inside the lease, shared reuse response, lease released in `finally` | `controllers/payment.controller.js`, `models/Booking.js` (`paymentLeaseUntil`, nullable) | F7 |
| Job IDs use `-`, sanitized so `:` cannot reach BullMQ | `services/queueService.js` | F8 |

Unit-test changes, stated explicitly:
- `controllers/__tests__/auth.controller.unit.test.js`: the two `verifyEmail` tests mocked only
  `save()`. They now also mock `User.updateOne` with an emulation that follows MongoDB's filter and
  update semantics. The assertions are unchanged.
- `services/__tests__/queueService.unit.test.js`: the two assertions encoded the `:` job-ID format
  that BullMQ rejects. They now assert the `-` format and that no `:` is present.

New test files:
- `backend/src/__integration_tests__/adminCityScope.integration.test.js`
- `backend/src/__integration_tests__/bookingStateRaces.integration.test.js`
- `backend/src/__integration_tests__/otpAttemptCap.integration.test.js`
- `backend/src/__integration_tests__/paymentDuplicateGuard.integration.test.js`
- `backend/src/__integration_tests__/support/isolateFromRedis.js`
- `backend/src/utils/__tests__/scope.unit.test.js`

The four database suites clear `REDIS_URL` for their own process. Their notifications then take the
documented inline fallback. Without this, fire-and-forget notifications recreated a queue connection
after teardown and the process never exited. The Redis suite runs unchanged in its own process.

### 5.1 Payment lease design

- `acquirePaymentLease()` is a conditional `findOneAndUpdate` on the booking:
  `{ _id, paymentLeaseUntil: null | < now }` sets `paymentLeaseUntil = now + 30s`.
- The in-flight check runs only after the lease is acquired. A request that acquires the lease after
  an earlier holder has released it is guaranteed to see that holder's payment.
- If the lease is held, the request replies with the in-flight payment, or 409 if none exists yet.
- `releasePaymentLease()` clears only the lease this request holds, in a `finally` block.
- A crashed holder cannot block the booking for longer than 30 seconds.
- No partial unique index was added. It cannot be validated on the local test double, and an index
  build over existing data could fail on production data that already contains duplicates.

## 6. Deployment checklist and rollback

Before deploy:
1. Rotate every credential listed in §7 and set the new values in the hosting provider's secret store.
   Do not reuse values from the uploaded archive.
2. Set `CORS_ORIGIN`, `RAZORPAY_WEBHOOK_SECRET`, and `VITE_SOCKET_URL` for the real environment.
   `render.yaml` should set `JWT_EXPIRES_IN` explicitly to the intended value (see F9).
3. Confirm `MONGO_URI` points at the intended production cluster and that the test suites are never run
   against it (they require `MONGO_TEST_URI` containing `test`).
4. Run the integration suites against a real MongoDB replica set with `MONGO_CONCURRENCY_TESTS=1`.

Migration: none required. `paymentLeaseUntil` is an optional, nullable field that existing documents
simply lack. No index changes.

Behaviour changes the frontend and support should expect:
- Booking accept / reject / start / complete can return **409** with a "reassigned" message when the
  worker no longer holds the booking.
- Admin assign and cancel can return **409** when the booking changed state after the admin loaded it.
- Payment creation can return **409** ("being prepared… try again") during a concurrent request within
  the 30-second lease window. Otherwise it returns the existing in-flight payment.
- OTP verification counts every attempt; a correct code after five attempts is refused.

Rollback: revert the patch. The old code ignores `paymentLeaseUntil`; a lease left set simply expires.
Email and notification jobs enqueued after the change use the `-` IDs; no old jobs ever existed with
`:` IDs because BullMQ rejected them.

## 7. Credentials

The uploaded archive contains `backend/.env` and `frontend/.env`. Git does not track them and they do
not appear in commit history, but the archive itself has been shared. Rotate, at minimum:
JWT signing secret; Razorpay key secret and webhook secret; SMTP password; Cloudinary API secret;
super-admin password. Values were not printed or copied into any artifact in this work.

## 8. Ordered next steps for launch readiness

1. Rotate the credentials in §7 and remove the `.env` files from any shared archive.
2. Run the concurrency suite and a stress test against a real MongoDB replica set. Add stress tests for
   the payment lease and the booking conditional writes. This is the only way to verify F3–F7 under load.
3. Fix F9: store `passwordChangedAt` (or a token version) on the user; reject access tokens issued
   before it; align `JWT_EXPIRES_IN` between code and `render.yaml`.
4. Decide the business rules: F17 (customer price confirmation), F18 (reassignment of in-progress
   jobs), F19 (verification gate before transacting), and whether refunds are in scope (F16).
5. Fix F11, F12, F13, F14, F15 with the same reproduction-first method used here.
6. Add defense in depth: F10 amount check on webhook capture (fail closed, record for manual review).
7. Finish the Phase A areas not yet inspected: sockets authentication, complaint and review
   ownership, earnings and financial reports, frontend route guards and API contract matching, and
   the phase reports under `docs/`, which have not been checked against the code.
8. CI: add a MongoDB service container and a Redis service container so the integration suites run on
   every pull request; add frontend lint to the workflow; add the missing `.env.example` files; correct
   the README.
9. Live integration checks in a staging environment with test credentials: Razorpay test mode,
   SMTP, Cloudinary, Socket.IO authenticated connection.

## 9. Features that need separate approval

Not audited in this pass and not part of launch stabilization: AI recommendations, voice search, cost
estimation, and phone OTP. Each needs a classification (implemented, partial, UI-only, not implemented,
or blocked) and a separate plan before any work starts.
