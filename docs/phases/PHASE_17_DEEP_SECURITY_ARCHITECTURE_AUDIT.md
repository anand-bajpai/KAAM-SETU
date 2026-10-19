# Phase 17 — Deep Security & Architecture Audit (audit only, no code changes)

Scope: the repository as it currently stands in the working tree, which is HEAD plus the Phase 16
changes (documented in `PHASE_16_AUDIT_REMEDIATION.md`). Every finding below was checked against code,
configuration, Git history, or a probe on synthetic data in a test database. No application code was
changed in this phase. No secret value was printed, copied, or stored in any artifact.

## 1. Executive summary

The codebase has a solid security foundation: JWT secret validation at boot, a CORS allow-list that never
falls back to `*`, rotating and hashed refresh sessions with reuse detection, Razorpay signature checks over
the raw body, a whitelist for self-edited profile fields, and server-side enforcement of roles and city
scope. Several earlier-phase claims hold up under inspection.

It is not safe to launch. The most serious findings are not in the logic that was tested in earlier phases:

1. **P0 — Worker personal data is exposed.** The unauthenticated endpoint `GET /api/v1/workers/public`, and
   the customer branch of `GET /api/v1/workers/:id`, return each approved worker's home `address`, GPS
   `location`, `verifiedBy` (an admin user id), `verifiedAt`, and `rejectionReason`. Confirmed by probe. The
   project's own security matrix states the opposite for `GET /:id`.
2. **P0 — A MongoDB Atlas connection string with embedded username and password is in Git history.** It was
   committed in `backend/.env.example` and later removed, but history retains it. Rotation is required; history
   rewriting alone does not remediate it.
3. **P0 — Live-looking credentials are inside the uploaded archive** (`backend/.env`, `frontend/.env`). Carried
   forward from Phase 16 and still open.

Beyond those, the main launch risks are: access tokens survive password reset and logout-all (JWT lifetime is
7 days in `render.yaml`); no account lockout on repeated failed logins; homepage copy promises things the
product does not do ("all professionals are background verified", a cost estimate); and an admin-permission
gap on worker profile reads.

Test results on the audited tree are green where tests exist, but coverage is narrow: there are no frontend
tests of any kind, the authenticated multi-instance Socket.IO verifier could not be confirmed, and no live
payment, email, or Cloudinary integration was exercised.

## 2. Architecture map

Backend (`backend/`, Node ESM, Express 4, Mongoose, BullMQ, ioredis, Socket.IO, Razorpay, Cloudinary, SMTP):

- `server.js` — builds the Express app directly (there is no `app.js`). Middleware order: `requestId`, `helmet`,
  CORS allow-list, `cookie-parser`, JSON body with raw-body capture for webhooks (1 MB limit), `sanitizeMongoQuery`,
  `preventParameterPollution`, request logger, global rate limiter, `/health`, then `/api/v1` routes, 404, error
  handler. `trust proxy` is set only from `TRUST_PROXY`.
- `src/routes/index.js` mounts 19 routers under `/api/v1` (auth, workers, bookings, payments, earnings, settlements,
  reviews, notifications, complaints, categories, services, admin/* sub-areas, health).
- `src/controllers` → `src/services` → `src/models` (User, Booking, Payment, CommissionSettlement, Payout, Review,
  Complaint, Notification, Category, Service, AuditLog, and related).
- Async: `src/queues` (BullMQ email, notification, cleanup), `src/workers` (consumers), `src/services/queueService.js`
  with inline fallback when Redis is absent.
- Real-time: `src/sockets/index.js` — JWT-authenticated Socket.IO, server-assigned rooms (`user:<id>`,
  `worker:<id>`, `admin`, `super_admin`, `city:<name>`), Redis adapter when `REDIS_URL` is set.
- Cache: `src/services/cacheService.js` (Redis, every entry requires a TTL).
- Config: `src/config/*` — `env.js` (boot-time security checks), `db.js`, `redis.js`, `razorpay.js`, `cloudinary.js`,
  `google.js`, `commission.js`.

Frontend (`frontend/`, React + Vite, Tailwind, React Router, react-hook-form):

- `App.jsx` routes wrapped in `ProtectedRoute` with `roles` props. These guards are UI-only. Backend enforcement is
  the control that matters, and the route table below shows it is present.
- Access token held in memory (`services/tokenStore.js`); refresh token in an httpOnly cookie. `localStorage` holds
  only a session hint flag and a legacy key that is migrated away from (`context/AuthContext.jsx`).
- Socket.IO client for live notifications and dashboards.

Deployment: `backend/render.yaml` (Render, health check `/api/v1/health/ready`, `TRUST_PROXY=1`), `frontend/vercel.json`,
GitHub Actions `.github/workflows/ci.yml` (backend unit tests and frontend build; frontend lint is not run in CI).

## 3. Role and permission matrix

Derived from `backend/src/routes/*.js`. "Route guard" is what the router enforces before the controller runs.
Object-level rules (ownership, city scope) are enforced in the controller or service and are noted where verified.

| Area | Route guard | Object-level rule (verified in code) |
|---|---|---|
| Auth register / login / OTP / reset | rate limiters only | — |
| `GET /auth/me`, profile, change-password, logout-all | `protect` | self only |
| `POST /auth/staff` | `authorize(admin)` | super_admin creates admins; admins need `manage_workers`/`manage_users`; worker city must be in managedCities |
| Bookings create / my / cancel / eligible-workers | `authorize(user)` | owner only |
| Bookings assigned / accept / reject / start / complete | `authorize(worker, admin)` | assigned worker, or admin in city with `manage_bookings` (checked in controller) |
| `GET /bookings/:id` | `protect` only | owner, assigned worker, or admin in city — **admin branch does not check `manage_bookings`** (see P1-4) |
| Admin booking list / assign / cancel | `admin` + `manage_bookings` | city scope enforced (fixed in Phase 16) |
| `GET /workers/public`, `/search`, `/match`, `/profile/:id` | none (public) | approved workers only — **`/public` returns full `workerProfile` (P0-1)** |
| `GET /workers/:id` | `protect` | worker: self; user: approved worker — **returns full `workerProfile` (P0-1)**; admin: city only (P1-4) |
| `GET /workers`, `/workers/stats`, verify / reject / suspend | `admin` + `manage_workers` / `verify_workers` | city scope enforced |
| Worker `PATCH /me`, `/me/availability` | `worker` | whitelist of self-editable fields |
| Payments create-order / verify | `user` | booking owner; amount derived server-side |
| Payments my | `user`, `worker` | own payments |
| Payments cash-collected | `worker` | assigned worker |
| `GET /payments/:id`, `/booking/:id` | `protect` | payment access checks in controller (verified in Phase 16 review) |
| Webhook `POST /payments/webhook` | none (signature verified) | HMAC over raw body |
| Earnings | `worker` | own |
| Settlements / payouts | `admin` + `manage_settlements` (via `payoutGuard`) | city scope in aggregation |
| Financial reports | `admin` + `view_financial_reports` | city scope enforced (403 on out-of-scope) |
| Reviews create / my / edit | `user` | booking owner, completed booking, unique per booking |
| Review moderate | `admin`, `super_admin` | — |
| Complaints create / me / by id | `user`, `worker` | booking owner or assigned worker; by-id checks owner or assigned worker |
| Admin complaints | `admin` + `manage_complaints` | city scope |
| Notifications | `protect` | recipient only (`findOneAndUpdate` on recipient) |
| Categories / services (public GET) | none | — |
| Admin categories / services | `admin`, `super_admin` + `manage_categories` / `manage_services` | — |
| Dashboard / analytics / queues | `admin` + `view_dashboard` | queue diagnostics are not city-scoped |
| Audit logs | `admin` + `view_audit_logs` | — |
| Health `/health`, `/api/v1/health`, `/ready` | none | readiness checks the database only |

Role hierarchy: `super_admin` satisfies every `authorize()` check; `requirePermission()` is bypassed for `super_admin`.

## 4. Security findings (ranked)

### P0 — critical

**P0-1. Worker personal data exposed publicly and to any customer.**
- Files: `backend/src/controllers/worker.controller.js` line 197 (`listPublicWorkers`, `User.find(filter).select("name workerProfile")`),
  line 313 (`getWorkerById`, customer branch, `.select("name workerProfile")`). Route: `backend/src/routes/worker.routes.js` line 21
  (`router.get("/public", listPublicWorkers)` — no `protect`).
- Evidence (synthetic probe, test database, field names only): the public response and the customer response both
  contain `workerProfile.address`, `workerProfile.location`, `verifiedBy`, `verifiedAt`, `rejectionReason`, `bio`,
  `skills`, `experience`, and `city`.
- Root cause: list and detail endpoints use a raw `select` of the whole subdocument. The safe projection already
  exists — `services/workerSearch.service.js` `PUBLIC_PROJECTION` (line 40) and `toPublicWorker()` — and is used
  by `/search`, `/match`, and `/profile/:id`, which is why those are not affected.
- Aggravating factor: `listPublicWorkers` caches the full response in Redis under `CacheKeys.workersPublic`
  (`constants/cacheKeys.js` line 49, keys of the form `workers:public:<city>:<category>`; pattern at line 50) for
  `TTL.WORKERS_PUBLIC`, so the exposure persists in cache after a code change until those keys expire or are deleted.
- Documentation conflict: `backend/SECURITY_MATRIX.md` describes `GET /:id` as "public-safe fields otherwise". That
  claim is false for customers in the current code.
- Immediate mitigation (requires approval, see §10): restrict both queries to the `PUBLIC_PROJECTION` allow-list,
  delete the `workers:public:*` cache keys after deploy, and confirm the worker self-view (`getWorkerById` worker branch,
  returns `req.user`) is unchanged. Frontend check: no component reads `address`, `location`, or `verifiedBy` from
  public endpoints. `WorkerProfileHub.jsx` reads `rejectionReason` from the worker's own profile view, so self-view
  must keep it.

**P0-2. MongoDB Atlas credential embedded in a URI, retained in Git history.**
- Evidence (`git` history, values not printed): the credential-bearing revisions of `backend/.env.example` are in
  commits `a7bf4c5` and `1758c01`. The `MONGO_URI` value has the `mongodb://` scheme, an Atlas host (`*.mongodb.net`),
  and an embedded username and password that are not placeholder-like. Later commits, including `938b091`, touched
  the same path. The file is absent at HEAD, but anything in history remains retrievable by anyone with a clone.
- Current tree: no Atlas URI appears in tracked files at HEAD (checked by pattern, boolean result only).
- Root cause: a real connection string was used as an example value and committed.
- Required action (operations, not code): rotate that database user's password in Atlas, review Atlas access logs for
  the period the history was exposed, and confirm the production `MONGO_URI` uses a different user. This phase did not
  compare the historical Atlas credential with the uploaded `backend/.env` value, because that would require reading a
  live secret; the owner should check that the two are not the same database user. Scrubbing history
  (for example with `git filter-repo`) is a separate decision that rewrites every clone; it does not change the fact
  that the credential was exposed.

**P0-3. Live-looking credentials inside the uploaded archive.** Carried from Phase 16 (F20). Still open. Rotate:
JWT signing secret, Razorpay key secret and webhook secret, SMTP password, Cloudinary API secret, super-admin password.
Values were not printed in this phase.

Verified not exposed: no backend secret value appears in the frontend build output (checked in Phase 16); no
Razorpay live key value appears in tracked files — the only `rzp_live_` and `rzp_test_` occurrences in history are
comments in `backend/render.yaml` (lines 97–99) and `docs/phases/PHASE_11A_DEPLOYMENT.md` line 70, and they contain
no key value; no private-key block pattern or AWS-style key pattern appears in any commit.

### P1 — high

**P1-1. Access tokens are not revoked by password reset, password change, or logout-all.**
- Files: `backend/src/middleware/auth.js` `protect()` (line 10): verifies the JWT and loads the user, checks `isActive`,
  and nothing else. No `tokenVersion`, `passwordChangedAt`, or session check. `backend/render.yaml` lines 72–73:
  `JWT_EXPIRES_IN=7d`. Code default is 15 minutes (`auth.controller.js`).
- Impact: a stolen access token remains valid for up to 7 days after the victim resets their password or revokes all
  sessions. Refresh sessions are revoked correctly; access tokens are not.
- Note: `assertSecurityEnv()` in `config/env.js` validates the secret but not the lifetime.

**P1-2. No account lockout after repeated failed logins.**
- Files: `backend/src/routes/auth.routes.js` line 32 (`loginLimiter`, per IP). `backend/src/models/User.js` has no
  failed-attempt or lockout fields. `login()` in `auth.controller.js` returns generic "invalid credentials" (good) but
  does not count failures per account.
- Impact: distributed credential stuffing across many IPs is not limited for a single account.
- Note: login timing differs for unknown emails (no bcrypt comparison); low severity alone, but adds to enumeration.

**P1-3. Public marketing and legal-risk claims not supported by the product.**
- `frontend/src/sections/SafetyBanner.jsx` line 15: "All professionals are background verified & trained". No
  background-verification step exists in the backend; worker verification is an administrator setting
  `workerProfile.verificationStatus`.
- `frontend/src/sections/Statistics.jsx` lines 8–12: hard-coded figures — 50,000+ happy customers, 10,000+ verified
  professionals, 500+ cities, 4.8 average rating, 24/7 support. Not computed from data.
- `frontend/src/constants/index.js` line 209: "You get a transparent cost estimate before confirming a booking."
  No cost-estimate feature exists in the backend or the booking UI (searched both).
- Impact: consumer-protection and misrepresentation exposure. These are product and legal decisions, not code defects,
  but they block launch until resolved.

**P1-4. Admin read access to worker profiles and booking detail is weaker than list access.**
- `GET /workers/:id` (`worker.routes.js` line 44, `protect` only). Controller admin branch (`worker.controller.js`
  roughly lines 315–330) checks `canManageCity` but not `manage_workers`, while `GET /workers` requires `manage_workers`.
- `GET /bookings/:id` (`booking.routes.js`, `protect` only): the admin branch checks city scope but not
  `manage_bookings` (per the Phase 16 read of `getBookingById`).
- Impact: an admin with no management permission but within a city can read full worker profiles (including the
  P0-1 fields) and booking details. Lower than P0 because it requires an admin account, but it is an inconsistency
  between list and detail authorization.

### P2 — medium

- **P2-1. Socket sessions survive suspension.** `suspendWorker` (`worker.controller.js` line 474) does not disconnect the
  worker's sockets. Authentication runs only at connect (`sockets/index.js` lines 72–118). A suspended worker keeps
  receiving events on their personal room until the connection ends.
- **P2-2. Profile photo validation trusts the client MIME type.** `backend/src/middleware/upload.js` line 24 and
  `fileFilter` check `file.mimetype` only. No magic-byte check. Cloudinary receives the raw bytes. Impact is limited
  by the raster-only allow-list, but a non-image payload declared as `image/png` is accepted.
- **P2-3. Complaints are not restricted by booking status.** `services/complaint.service.js` `createComplaint` (line 158)
  checks ownership (lines 166–172) but not booking state, so a complaint can be raised against a pending or cancelled
  booking. This may be intended; it needs a business decision.
- **P2-4. Registration reveals whether an email exists.** Duplicate registration returns 409 (carried from Phase 16).
- **P2-5. Password-reset token redeemable twice under a race; webhook does not compare captured amount; cash collection
  can notify twice.** All carried from Phase 16 (F10–F12). Commission remains idempotent.
- **P2-6. Newsletter form shows success without saving.** `frontend/src/components/Footer/Footer.jsx` lines 46–52: the
  handler sets `submitted` and clears the field; a code comment says the API is "ready — wire to services/api.js".
  No request is made. Users are told they subscribed when nothing was recorded.
- **P2-7. Frontend has no tests of any kind.** `frontend/package.json` scripts: `dev`, `build`, `preview`, `lint`. No test
  runner dependency; zero `*.test.*` files under `frontend/src`. Frontend journeys are therefore NOT TESTED.
- **P2-8. CI does not run frontend lint** (`.github/workflows/ci.yml`), and does not run integration tests against a
  database or Redis. The existing Phase 16 suites are not in CI.
- **P2-9. Documented `.env.example` files are absent** at HEAD (README and `.gitignore` refer to them). A template
  existed in history and carried a real value (P0-2), so the project has no clean, sanctioned template today.
- **P2-11. Critical money and identity logic has no dedicated unit tests.** Checked against the test file list (43 unit
  test files): there are no tests for `utils/money.js`, `services/commission.service.js`, `services/settlement.service.js`,
  `services/earnings.service.js`, `utils/razorpaySignature.js`, the Razorpay webhook handler, `services/review.service.js`,
  `services/complaint.service.js`, or `controllers/worker.controller.js`. Payment controller tests
  (`paymentLogging`, `paymentAuditLog`) check source patterns for logging and audit calls, not behavior.
- **P2-10. Unused frontend components.** `AIFeatures.jsx`, `DownloadApp.jsx`, `TrendLineChart.jsx`,
  `WorkerEarningsSummary.jsx` are imported nowhere and rendered nowhere. Dead code; AI features are not shown to users.

### P3 — low

- **P3-1.** Duplicate review on a race: `Review.booking` has a unique index (`models/Review.js` line 11), so the database
  prevents duplicates, but no `11000` mapping exists in `review.service.js` or the controller, so the loser gets a 500
  instead of 409.
- **P3-2.** Complaint duplicate check is check-then-create (`complaint.service.js` around line 184) with no unique index.
- **P3-3.** City-room membership is fixed at connect time (`sockets/index.js` lines 143–152). Targeted notifications
  re-read scope from the database, so the practical impact is small; documented in code.
- **P3-4.** `/api/v1/health/ready` checks MongoDB only. Redis and queue health are not part of readiness.
- **P3-5.** Admin audit-log viewer and queue diagnostics have no frontend; they exist only in the API.
- **P3-6.** Stale or incorrect comments: `backend/src/config/cloudinary.js` line 4 says Cloudinary is "not wired to any
  route yet" (it is used by profile photo upload). `docs/phases/PHASE_15_COMPLETION_REPORT.md` and other reports cite
  older test counts (for example "174 tests"); current backend count is 377.
- **P3-7.** Frontend lint: 0 errors, 18 warnings (`npm run lint`).
- **P3-8.** Test fixtures at HEAD use Atlas-shaped connection strings (`backend/src/config/__tests__/db.unit.test.js`,
  `backend/src/config/__tests__/env.unit.test.js`). Compared by equality, their user, password, and host are not the
  committed credential from P0-2, so they expose nothing new. They should still use obviously fake hosts so future
  scans do not raise false alarms or mask real ones.

### Resolved in the audited tree (Phase 16, verified by tests)

Admin city-scope bypass (F1, F2); booking lifecycle races (F3–F5); OTP attempt cap under stale reads (F6); duplicate
in-flight payment creation (F7); BullMQ rejecting colon-separated job IDs so every email and notification fell back
inline (F8). Evidence and test files are listed in `PHASE_16_AUDIT_REMEDIATION.md`.

## 5. Database and architecture consistency

Schemas and indexes observed (`backend/src/models`):

- `User`: unique email; `workerProfile` embedded subdocument (categories, city, address, geo `location`,
  `verificationStatus`, `verifiedBy`, `verifiedAt`, `rejectionReason`, `isAvailable`, `rating`, `reviewCount`,
  `completedJobs`, `profileImage`); `adminProfile` (`managedCities`, `permissions`); password `select: false`, hashed in
  pre-save. Geo index on `location` (2dsphere).
- `Booking`: references to User; `status` state machine; `price`, `paymentStatus`, `paymentMethod`, `totalAmount`;
  `paymentLeaseUntil` (Phase 16, nullable).
- `Payment`: `gatewayOrderId`, `transactionId` **without unique indexes** (webhook idempotency relies on application logic
  and on the commission `not_applicable` guard). In-flight duplicate prevention is application-level (Phase 16 lease).
- `CommissionSettlement`: partial unique index prevents double settlement of a payment (verified in code; not verified
  on a real MongoDB in this phase).
- `Payout`: payments claimed atomically with `payout: null` as the condition; transfer reference unique.
- `Review`: unique `booking` index. `Complaint`: non-unique compound indexes. `Notification`: `recipient` + `createdAt`.

Consistency assessment:

- Booking ↔ Payment: payment creation, verification, and cash collection are guarded by application logic and the
  Phase 16 lease. Not verified under concurrency on a real MongoDB.
- Commission ↔ Payment: the commission status machine (`not_applicable` → `due` → `settled`) is idempotent in amount.
  Duplicate notifications are possible (F11).
- Settlement ↔ Commission: unique partial index plus status check. Code path verified by reading; not exercised
  end-to-end.
- Worker earnings ↔ Payout: atomic claim with release on failure; cancel-release is a second step (F15, repairable).
- Review ↔ Booking: unique index; `rating` aggregation recomputed by service code (not verified end-to-end).
- Complaint ↔ Booking: no status guard (P2-3); duplicate race (P3-2).
- Notification: created before emit; emit failure falls back inline. Created records are scoped to recipient.

Transaction handling: `withTransaction` helper falls back to non-transactional execution when transactions are
unsupported. Production Atlas supports transactions; the fallback is therefore a silent non-atomic path if it is ever
taken on a standalone server. Recommend logging when the fallback is used.

Duplicate-record risks: payments (Phase 16 lease, no DB-level guarantee), complaints (P3-2), reviews (protected by
unique index), notifications (no dedupe; acceptable), worker profiles (unique email prevents duplicate accounts).

## 6. Workflow inventory and status

Status key: PASS = verified by tests run in this phase. FAIL = confirmed defect. NOT TESTED = code reviewed or existing
tests not re-run here. BLOCKED = requires external credentials or infrastructure not available.

| # | Workflow | Implementation (key files) | Validation / authorization gaps | Existing tests | Status |
|---|---|---|---|---|---|
| 1 | Customer registration and authentication | `auth.controller.js` (register, login, verifyEmail, reset), `auth.routes.js`, `middleware/auth.js`, `services/session.service.js` | P1-1 token revocation; P1-2 no lockout; P2-4 enumeration; unverified accounts may transact (by design) | Unit: auth controller (21 tests); integration: `otpAttemptCap` (4 pass, 1 opt-in skip) | FAIL (P1-1, P1-2, P2-4) |
| 2 | Service search and booking | `worker.controller.js` (`listPublicWorkers`, `getWorkerById`), `workerSearch.service.js`, `booking.controller.js` (create, eligible workers) | **P0-1 exposure of address, location, admin ids** | No dedicated `worker.controller` unit test; `booking.controller` unit tests exist; no test asserts the public response field set | FAIL (P0-1) |
| 3 | Worker verification and job acceptance | `worker.controller.js` (verify/reject/suspend), `booking.controller.js` (accept, reject), Phase 16 transition guards | P2-1 sockets survive suspension | Integration: `bookingStateRaces` (8/8 PASS on reassignment and accept/reject races); verification end-to-end NOT TESTED | PASS for accept/reject race guards; NOT TESTED for verification flow |
| 4 | Job start, completion, cancellation | `booking.controller.js` (start, complete, cancel), `adminBooking.service.js` (cancel, assign) | Worker sets final price with no customer confirmation (business decision); admin reassigns in-progress jobs (business decision) | Integration: `bookingStateRaces` covers start, complete, admin cancel races | PASS for race-guarded transitions; NOT TESTED for end-to-end lifecycle with notifications |
| 5a | Cash payment | `payment.controller.js` (create, cash-collected) | F11 duplicate notifications | Integration: `paymentDuplicateGuard` 5/5 PASS | PASS for duplicate guard; NOT TESTED for full cash flow |
| 5b | Razorpay payment | `payment.controller.js` (create-order, verify, webhook), `utils/razorpaySignature.js`, `config/razorpay.js` | F10 amount check (defense in depth); retries and duplicate events reviewed, not exercised | No unit test for `razorpaySignature.js` or the webhook handler (P2-11); no live tests | BLOCKED — requires Razorpay test-mode credentials and reachable endpoint |
| 6 | Commission calculation and worker settlement | `services/commission.service.js`, `money.js`, `settlement.service.js`, `payout.service.js`, `earnings.service.js` | F11, F15; no refund flow (F16) | `payout.service.unit.test.js` only; no dedicated tests for `money.js`, `commission.service.js`, `settlement.service.js`, `earnings.service.js` (P2-11) | NOT TESTED |
| 7 | Admin and super_admin operations | `adminBooking.routes/controller/service`, `dashboard`, `financialReport`, `adminComplaint`, `adminCategory`, `adminService`, `auth.controller` createStaff | P1-4 admin read inconsistency; queue diagnostics not city-scoped (P3) | Integration: `adminCityScope` 10/10 PASS (booking and worker list scope, ID search) | PASS for city scope; FAIL for P1-4 permission consistency |
| 8 | Reviews, complaints, notifications | `review.service.js`, `complaint.service.js`, `notification.service.js`, `notification.controller.js` | P2-3 complaint status; P3-1 review race returns 500; P3-2 complaint duplicates | `notification.service.unit.test.js` and notification queue/worker tests exist; no unit tests for `review.service.js` or `complaint.service.js` (P2-11); no integration tests | NOT TESTED (ownership reviewed by reading only; not counted) |
| 9a | Email (SMTP) | `services/email.service.js` (nodemailer transport), `queues/email.queue.js`, `workers/` | Email job IDs were rejected by BullMQ before Phase 16 (fixed, unit-tested) | Unit: queue service (12 pass) | BLOCKED — no SMTP test credentials; not contacted |
| 9b | Cloudinary | `config/cloudinary.js`, `middleware/upload.js`, `auth.controller` uploadProfilePhoto/removeProfilePhoto | P2-2 MIME-only validation; P3-6 stale comment | No upload tests | BLOCKED — no Cloudinary test credentials; NOT TESTED |
| 9c | Redis (queues, cache, Socket.IO adapter) | `config/redis.js`, `queues/*`, `services/cacheService.js`, `sockets/index.js` | P3-4 readiness excludes Redis | Integration: `redisRealInfra` 15/15 PASS against a real local Redis 7 | PASS |
| 9d | Socket.IO | `sockets/index.js` | P2-1 suspension; P3-3 city rooms | Verifier `verify-socketio-multi-instance`: ALL CHECKS PASSED (two instances, Redis adapter). Verifier `verify-authenticated-multi-instance`: exit 1, `timeout waiting for booking:new`, after both instances logged "MongoDB disconnected" at start | PASS for cross-instance delivery; NOT VERIFIED for authenticated flow (see §7) |

Frontend journeys (customer, worker, admin) are NOT TESTED: no test tooling exists (P2-7). Route guards are present
in `App.jsx` and are UI-only; backend authorization was verified by the route table in §3.

## 7. Test results (actual, on the audited working tree, this phase)

| Command | Result |
|---|---|
| `cd backend && npm test` (clean environment, `NODE_ENV=test`) | `tests 377 · pass 377 · fail 0 · skipped 0` |
| `cd backend && REDIS_URL=redis://127.0.0.1:6379 MONGO_TEST_URI=<test database> npm run test:integration` | `tests 43 · pass 42 · fail 0 · skipped 1` — the skip is the opt-in parallel OTP burst (`MONGO_CONCURRENCY_TESTS=1`, needs real MongoDB) |
| `cd backend && npm run verify:socketio-multi-instance` (with `REDIS_URL`) | exit 0, `ALL CHECKS PASSED` |
| `cd backend && npm run verify:authenticated-multi-instance` (throwaway local secret, local test database) | exit 1, `PHASE13C2_VERIFICATION_ERROR: timeout waiting for booking:new`. Both instances logged `MongoDB disconnected` during startup. Not classified as an application failure: the most likely cause is the local MongoDB stand-in, but this was not proven. Status NOT VERIFIED. |
| `cd frontend && npm run lint` | `0 errors, 18 warnings` |
| `cd frontend && npm run build` | exit 0, built in 9.73 s |
| Synthetic exposure probe (test database, field names only) | confirmed P0-1 on `/workers/public` and `/workers/:id` (customer) |
| Git history scan (commit hashes and field names only; values not printed) | 18 commits; credential-key lines found only in `backend/.env.example` at `a7bf4c5` and `1758c01`; Atlas-style embedded credentials confirmed present in that history |

Environment notes: the local test services (PostgreSQL 16, FerretDB on that backend, Redis 7) stopped between turns and
were restarted each time. The FerretDB stand-in does not support partial unique indexes or `2dsphere` indexes, and its
conditional updates are not atomic under concurrent writers. Concurrency and index behavior are therefore NOT VERIFIED
against MongoDB. Frontend and backend source were not modified in this phase.

## 8. File-level findings and root causes (summary)

| File | Function / location | Finding | Root cause |
|---|---|---|---|
| `backend/src/controllers/worker.controller.js` | `listPublicWorkers` (line 197); `getWorkerById` customer branch (line 313) | P0-1 | Raw subdocument `select` instead of the allow-list used elsewhere |
| `backend/src/routes/worker.routes.js` | line 21 | P0-1 (exposure surface) | Public route on a list that returns full profile |
| `backend/src/services/workerSearch.service.js` | `PUBLIC_PROJECTION` (line 40), `toPublicWorker` | Correct; should be the shared allow-list | — |
| `backend/SECURITY_MATRIX.md` | `GET /api/v1/workers/:id` row | Documentation contradicts code | Matrix written against intended design |
| `.env.example` history (`a7bf4c5`, `1758c01`) | `MONGO_URI` | P0-2 | Real value committed as example |
| `backend/render.yaml` | lines 72–73 | P1-1 | 7-day access token lifetime |
| `backend/src/middleware/auth.js` | `protect()` (line 10) | P1-1 | No token version or password-changed check |
| `backend/src/routes/auth.routes.js` | line 32 | P1-2 | Per-IP limiter only |
| `frontend/src/sections/SafetyBanner.jsx` | line 15 | P1-3 | Marketing copy without backing process |
| `frontend/src/sections/Statistics.jsx` | lines 8–12 | P1-3 | Static figures |
| `frontend/src/constants/index.js` | line 209 | P1-3 | Feature promised but not built |
| `backend/src/controllers/worker.controller.js` | `getWorkerById` admin branch (~lines 315–330) | P1-4 | City check without permission check |
| `backend/src/controllers/booking.controller.js` | `getBookingById` admin branch | P1-4 | Same pattern |
| `backend/src/controllers/worker.controller.js` | `suspendWorker` (line 474) | P2-1 | No socket disconnect |
| `backend/src/middleware/upload.js` | `fileFilter` (lines 24–37) | P2-2 | Declared MIME only |
| `backend/src/services/complaint.service.js` | `createComplaint` (line 158) | P2-3 | No booking-status guard |
| `frontend/src/components/Footer/Footer.jsx` | `handleSubmit` (lines 46–52) | P2-6 | UI-only success |
| `.github/workflows/ci.yml` | jobs | P2-8 | Frontend lint and integration tests not in CI |
| `frontend/src/sections/AIFeatures.jsx`, `DownloadApp.jsx`, `frontend/src/components/dashboard/TrendLineChart.jsx`, `WorkerEarningsSummary.jsx` | whole files | P2-10 | Unused |
| `backend/src/services/review.service.js` | `createReview` (line 81; duplicate lookup line 115) | P3-1 | No duplicate-key mapping |
| `backend/src/services/complaint.service.js` | duplicate check (around line 184) | P3-2 | Check-then-create |
| `backend/src/config/cloudinary.js` | line 4 | P3-6 | Stale comment |
| `backend/src/config/__tests__/db.unit.test.js`, `env.unit.test.js` | fixtures | P3-8 | Atlas-shaped test URIs |

Not found: `backend/src/app.js` (the Express app is in `server.js`); no unused backend modules other than the two
operator scripts `utils/seedSuperAdmin.js` and `utils/resetSuperAdminPassword.js`, which are run through npm scripts
(`seed:admin`, `reset:admin`).

## 9. Integration blockers

- **Razorpay:** needs test-mode key ID and secret, a webhook secret configured on the Razorpay dashboard, and a public
  endpoint to receive webhooks. Without them, checkout, verification, and webhook retry behavior remain NOT VERIFIED.
- **SMTP:** needs a test mailbox and SMTP credentials. Email delivery, OTP email, and password-reset email are NOT VERIFIED.
- **Cloudinary:** needs test credentials. Profile photo upload and removal are NOT VERIFIED.
- **Real MongoDB:** concurrency guarantees for Phases 16 fixes require a replica set. The parallel OTP test and payment
  lease stress tests are not run.
- **Authenticated Socket.IO verifier:** NOT VERIFIED on the local stand-in; re-run against a real MongoDB with a valid test
  secret.
- **Credential rotation:** requires the owner of the Atlas project, the Razorpay dashboard, and the SMTP and Cloudinary
  accounts. Not performed.
- **Frontend tests:** no framework is installed; adding one is a dependency decision that needs approval.

## 10. Recommended order of fixes

1. **P0-1 (code, approval required).** Restrict `listPublicWorkers` and the customer branch of `getWorkerById` to the
   `PUBLIC_PROJECTION` allow-list; delete the `workers:public:*` cache keys after deploy; add a regression test using
   synthetic data that asserts the response keys. The response shape changes (fields removed), so approval is needed.
2. **P0-2 and P0-3 (operations, immediate).** Rotate the Atlas database user password, the JWT secret, Razorpay keys,
   SMTP, Cloudinary, and the super-admin password. Review Atlas access logs. Decide whether to scrub Git history; if so,
   coordinate all clones.
3. **P1-1 (code, approval required).** Add `passwordChangedAt` (or a token version) to `User`; reject access tokens issued
   before it in `protect()`; set `JWT_EXPIRES_IN` in `render.yaml` to a short value (for example 15m) and rely on the
   refresh flow.
4. **P1-2 (code).** Account lockout or progressive delay after N failed logins per account, stored on `User`, with a
   reset on success.
5. **P1-4 (code).** Require `manage_workers` for admin reads of `GET /workers/:id` and `manage_bookings` for admin reads
   of `GET /bookings/:id`, matching the list endpoints.
6. **P1-3 (product and legal).** Remove or substantiate the background-verification claim, the static statistics, and the
   cost-estimate promise before launch.
7. **P2 items.** Socket disconnect on suspension (P2-1); magic-byte image validation (P2-2); complaint status rule (P2-3);
   newsletter integration or removal (P2-6); CI additions and frontend test tooling (P2-7, P2-8); `.env.example` files
   (P2-9); remove dead components (P2-10).
8. **P3 items** as capacity allows.

## 11. Single highest-priority next action

**Restrict the worker projections so that unauthenticated and customer requests never receive `address`, `location`,
`verifiedBy`, `verifiedAt`, or `rejectionReason`.**

Files and functions:
- `backend/src/controllers/worker.controller.js` — `listPublicWorkers` (line 197, `.select("name workerProfile")`) and
  `getWorkerById`, customer branch (line 313). Replace both selects with the `PUBLIC_PROJECTION` allow-list already defined
  in `backend/src/services/workerSearch.service.js` (line 40) and shape the response with `toPublicWorker()`.
- Keep `getWorkerById`'s worker self-view branch (around line 303, returns `req.user`) unchanged; it is the only place that
  legitimately needs `rejectionReason`.
- Delete the Redis keys matching `workers:public:*` (`CacheKeys.workersPublicPattern`) after deploy so the exposed
  responses are not served from cache.
- Add a regression test under `backend/src/controllers/__tests__/` that asserts the public and customer response keys
  exclude the five fields, using synthetic data.

This change needs your approval before I make it. Rotating the Atlas credential (P0-2) is equally urgent but is an
operations action outside the code; it should happen in parallel and does not wait on the code change.

No code, configuration, dependency, or secret was changed in this phase. The only file added is this report.
