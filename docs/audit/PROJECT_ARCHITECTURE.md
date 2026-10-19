# KaamSetu — Architecture (Phase 1)

Every path, route, model, and event below was read from the source tree in this phase. Where a concept appears
in the README or an earlier report but not in code, it is marked **absent**.

## 1. Layout

```
backend/
  server.js                   Express app and Socket.IO bootstrap (no app.js; the app is built here)
  src/config/                 env validation, db, redis, razorpay, cloudinary, google, commission
  src/routes/                 router per resource; index.js mounts 19 routers under /api/v1
  src/controllers/            request handlers (booking, payment, worker, auth, review, complaint, …)
  src/services/               business logic (commission, settlement, payout, earnings, session, email, …)
  src/models/                 Mongoose schemas (12 models, listed in §3)
  src/middleware/             auth (protect, authorize, requirePermission), rate limiters, upload, security, errors
  src/queues/ + src/workers/  BullMQ queues and consumers: email, notification, cleanup
  src/sockets/index.js        Socket.IO auth, rooms, event emitters, Redis adapter wiring
  src/constants/              socket event names, cache keys, audit action names, permissions
  src/__integration_tests__/  DB- and Redis-dependent suites (opt-in via MONGO_TEST_URI / REDIS_TEST_URL)
  scripts/                    multi-instance verifiers (Socket.IO, authenticated Socket.IO)

frontend/
  src/App.jsx                 33 path declarations; ProtectedRoute wrapper
  src/pages/                  Home, Auth (7), Dashboard (11), Bookings, Workers, Services, Notifications, Account, Legal
  src/components/             dashboard panels, workers/WorkerCard.jsx, auth guards, notifications, layout
  src/context/                AuthContext.jsx, SocketContext.jsx
  src/hooks/                  useNotifications, useBookableCategories, scroll/count helpers
  src/services/               API clients per resource (bookingService, workerService, …) and tokenStore.js
  src/sections/               marketing sections for the homepage (several are hard-coded — see BASELINE B-12)
```

## 2. Entry points

| Side | Entry | Notes |
|---|---|---|
| Backend | `backend/server.js` | `assertSecurityEnv()` and `assertDatabaseEnv()` run first; `start()` connects MongoDB, then Redis (optional), then listens |
| Backend scripts | `npm run start`, `npm run dev` (nodemon) | seeding: `seed:admin`, `seed:categories`, `migrate:categories`, `reset:admin` |
| Frontend | `frontend/src/main.jsx` → `App.jsx` | Vite; build output `frontend/dist` |

## 3. Data model (Mongoose, `backend/src/models`)

| Model | Holds | Key constraints observed |
|---|---|---|
| `User` | customers, workers (embedded `workerProfile`), admins (`adminProfile.managedCities`, `permissions`), super admins | unique email; password `select: false`, bcrypt in pre-save; geo index on `workerProfile.location` |
| `RefreshToken` | hashed refresh-session records | rotation with reuse detection (`services/session.service.js`) |
| `Booking` | customer request, status, price, payment fields, `paymentLeaseUntil` | status state machine enforced by conditional `findOneAndUpdate` in controllers |
| `Payment` | one per payment attempt; `gatewayOrderId`, `transactionId`, `commissionStatus`, `payout` | **no unique index** on `gatewayOrderId` or `transactionId` (application-level idempotency only) |
| `CommissionSettlement` | cash commission settled to the platform | partial unique index prevents double settlement of one payment |
| `WorkerPayout` | payout batch to a worker | payments claimed atomically with `payout: null` |
| `Review` | rating per booking | unique index on `booking` |
| `Complaint` | dispute on a booking | non-unique compound indexes; no booking-status guard |
| `Notification` | per-recipient notification | indexed by recipient and createdAt |
| `Category`, `Service` | service catalogue | canonical category resolution in `categoryResolver.service.js` |
| `AuditLog` | admin and security actions | read through `/admin/audit-logs` |

**Absent:** quote, quote-approval, refund, alert, and rescheduling models. None of these exists.

## 4. Backend route map (`backend/src/routes/index.js`)

Every router is mounted under `/api/v1`.

| Mount | Router | Who | Main endpoints |
|---|---|---|---|
| `/auth` | auth | public + `protect` | register, login, refresh, logout, verify-email, forgot/reset password, `/me`, profile, photo, `/staff` (admin create) |
| `/workers` | worker | public, `protect`, admin | `/public`, `/search`, `/match`, `/profile/:id`, `/:id` (customer, worker, admin, super_admin branches), `/`, `/stats`, `/:id/verification` |
| `/bookings` | booking | customer, worker, admin | create, `/my`, `/eligible-workers`, `/assigned`, `/:id/accept|reject|start|complete|cancel`, `/`, `/stats`, `/:id` |
| `/payments` | payment | customer, worker, admin, webhook | create-order, verify, `/webhook` (signature verified), cash-collected, `/my`, `/booking/:id`, `/:id` |
| `/earnings` | earnings | worker | summary, history |
| `/settlements` | settlement | admin + `manage_settlements` | due commissions, settle, history |
| `/admin/financial` | financialReport | admin + `view_financial_reports` | read-only reports |
| `/admin/bookings` | adminBooking | admin + `manage_bookings` | list, detail, matching workers, assign, cancel |
| `/categories`, `/admin/categories` | category | public + admin | catalogue read; admin CRUD |
| `/services`, `/admin/services` | service | public + admin | catalogue read; admin CRUD |
| `/reviews` | review | customer, admin | create, mine, edit, worker reviews, moderate |
| `/complaints`, `/admin/complaints` | complaint | customer, worker, admin | create, mine, by id; admin list, resolve |
| `/notifications` | notification | `protect` | list, mark read, read-all |
| `/admin` | dashboard | admin + `view_dashboard` | stats, analytics, queues |
| `/admin/audit-logs` | adminAuditLog | admin + `view_audit_logs` | list, by id |
| `/health` | health | public | `/` (liveness), `/ready` (database; Redis and queues reported) |

Global middleware (`server.js`): request id, helmet, CORS allow-list (never `*`), cookie parser, JSON body
limit 1 MB with raw body capture for the webhook, `express-mongo-sanitize`, `hpp`, request logger, global
rate limiter. `trust proxy` is set only from `TRUST_PROXY`.

## 5. Authorization

- `protect` (`middleware/auth.js`): verifies the access JWT, loads the user, rejects inactive accounts.
- `authorize(...roles)`: `super_admin` passes every check.
- `requirePermission(p)`: delegates to `User.hasPermission()`, which returns true for `super_admin`.
- Object-level rules (ownership, assigned worker, city scope) live in controllers and services. Verified
  examples: `workerAdminAccess` and `adminCityScope` integration suites.
- Access tokens are not revoked by password change, reset, or logout-all (BASELINE B-2).

## 6. Real-time and background work

| Concern | Implementation | Notes |
|---|---|---|
| Socket.IO auth | JWT verified in handshake, user reloaded, inactive rejected (`sockets/index.js`) | sockets are not disconnected on suspension (Phase 17 P2-1) |
| Rooms | server-assigned only: `user:<id>`, `worker:<id>`, `city:<name>`, `admin`, `super_admin` | no client-side join handler exists |
| Events | `booking:new`, `booking:accepted`, `booking:rejected`, `booking:started`, `booking:completed`, `booking:cancelled`, `booking:reassigned`, `booking:worker_assigned`, `booking:assignment_updated`, `complaint:created`, `complaint:assigned`, `commission:settled`, … (`constants/socketEvents.js`) | |
| Multi-instance | Redis adapter when `REDIS_URL` is set | `verify:socketio-multi-instance` passed; authenticated variant not verified |
| Queues | BullMQ: `email`, `notification`, `cleanup` | job IDs now use `-` separators (colon rejected by BullMQ, fixed in Phase 16) |
| Fallback | inline send when Redis or queues are unavailable | logged as a warning on boot |
| Cache | Redis, namespaced keys, every entry has a TTL | public worker list namespace `workers:public-v2:` (Phase 18) |

## 7. Payment, commission, settlement flow (as implemented)

1. `POST /payments/create-order` — server derives the amount from `booking.price` (`utils/bookingPrice.js`),
   creates a `Payment` under a per-booking lease (Phase 16), and for online payments creates the Razorpay order.
2. `POST /payments/verify` — checks the Razorpay checkout signature (HMAC, constant-time compare), then marks
   the payment paid and calculates commission once.
3. `POST /payments/webhook` — verifies the signature over the raw body. Captured amount is **not** compared
   with the stored amount (BASELINE B-5).
4. Cash: the worker confirms collection (`cash-collected`); the commission is then due and is settled by an admin
   through `/settlements`.
5. Worker earnings and payouts (`earnings.service.js`, `payout.service.js`): payments are claimed atomically for
   a payout batch.
6. **Refunds: absent** (BASELINE B-6). Quotes: absent (BASELINE B-9).

## 8. Frontend structure

- Authentication state: `context/AuthContext.jsx`. The access token is held in memory (`services/tokenStore.js`);
  the refresh token is an httpOnly cookie. `localStorage` holds only a session hint and a legacy key.
- Route guard: `components/auth/ProtectedRoute.jsx` — role-based redirects. This is UI only; the backend enforces
  access.
- Dashboards: `pages/Dashboard/UserDashboard.jsx` (customer), `WorkerDashboard.jsx` (worker), `AdminDashboard.jsx`
  and `AdminBookings.jsx` / `AdminComplaints.jsx` (admin), `SuperAdminDashboard.jsx` (super admin). Panels live in
  `components/dashboard/`.
- Booking: `components/dashboard/BookingCreateForm.jsx` (state in React only — not persisted),
  `pages/Bookings/BookingDetails.jsx`.
- Public discovery: `pages/Workers/WorkerSearch.jsx`, `pages/Workers/WorkerPublicProfile.jsx`,
  `components/workers/WorkerCard.jsx`, `pages/Services/ServiceCatalog.jsx`. The four public routes are reachable
  without login (`App.jsx`).
- Notifications: `hooks/useNotifications.js`, `components/notifications/NotificationBell.jsx`.

## 9. Configuration

Names only (values are never recorded in this repository):

| Variable | Required | Validated where |
|---|---|---|
| `JWT_SECRET` | yes; ≥ 32 characters | `assertSecurityEnv()` — refuses to start in production without it |
| `MONGO_URI` | yes in production | `assertDatabaseEnv()` |
| `CLIENT_URL`, `CORS_ORIGIN` | recommended | CORS allow-list falls back to `CLIENT_URL` |
| `TRUST_PROXY` | production behind a proxy | `server.js` |
| `REDIS_URL` | optional | absent → cache, queues, adapter disabled with warnings |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | for payments | webhook returns 503 when the secret is unset |
| `EMAIL_*`, `CLOUDINARY_*`, `GOOGLE_CLIENT_ID`, `SUPER_ADMIN_*` | for their features | per module |
| `JWT_EXPIRES_IN` | optional | set to `7d` in `render.yaml`; code default is 15 minutes (BASELINE B-2) |
| `MONGO_TEST_URI`, `REDIS_TEST_URL` | tests only | must name a test database / a local Redis; the suites refuse other values |

Frontend: `VITE_API_BASE_URL`, `VITE_SOCKET_URL`, `VITE_APP_NAME`, `VITE_GOOGLE_CLIENT_ID`. These are public by design;
the production bundle was checked and contains no backend secret value (Phase 16).

## 10. Deployment

| File | Purpose | State |
|---|---|---|
| `backend/render.yaml` | Render service: build, start, health check `/api/v1/health/ready`, env keys | present; `JWT_EXPIRES_IN=7d` (BASELINE B-2); no `.env.example` exists to cross-check keys |
| `frontend/vercel.json` | Vercel SPA rewrites | present |
| `.github/workflows/ci.yml` | backend unit tests; frontend build | frontend lint and integration suites not run in CI (BASELINE B-7) |

Staging and production configurations are not present in the repository, so staging-to-production consistency
cannot be checked from source (see `RELEASE_READINESS.md`, to be produced).
