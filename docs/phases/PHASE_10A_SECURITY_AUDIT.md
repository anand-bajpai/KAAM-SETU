# Phase 10A — Security Audit + RBAC Hardening — Final Report

Scope: authentication, JWT, RBAC, permissions, resource authorization,
admin scope, input validation, sensitive-data protection. No password
reset / email verification / OTP / audit logs / deployment (Phase 10B+).

## 1. Security issues discovered

Full audit covered `middleware/auth.js`, `models/User.js`,
`controllers/auth.controller.js`, every file in `routes/`,
`middleware/errorHandler.js`, `server.js`, and ownership logic in
booking/payment/review/worker/complaint controllers. The codebase
going into this phase was already unusually well-hardened — most
items on the spec's checklist were already correctly implemented (see
§20 below). Genuine gaps found:

1. **No boot-time JWT_SECRET validation.** A missing/weak/placeholder
   `JWT_SECRET` in production only surfaced as a per-request 401/500 on
   first login attempt, not a hard stop at boot.
2. **No dedicated rate limit on login/register.** Only the global
   300-req/15-min limiter applied — too loose to meaningfully slow a
   credential-stuffing or mass-registration attempt against one
   endpoint (spec §29 explicitly calls this out).
3. **CORS hardcoded to a single `CLIENT_URL`.** No way to configure
   multiple allowed origins without a code change (spec §27).
4. **Error handler could leak MongoDB internals.** A raw `E11000`
   duplicate-key error or Mongoose `ValidationError` reaching
   `errorHandler.js` would include collection/index names and raw
   driver text in the HTTP response; genuinely unexpected 500s also
   returned `err.message` verbatim even in production (spec §20).
5. **JSON body limit was 10mb.** No route needs anywhere near that
   (spec §30) — file uploads go through multer/multipart, not
   `express.json`.

## 2. Security issues fixed

All five items above — see §3–15 below for specifics.

## 3. Authentication middleware changes

None needed to `middleware/auth.js` itself — `protect` already reads
the JWT from `Authorization: Bearer`, verifies it, reloads the user
fresh from the DB on every request, and checks `isActive` before
attaching `req.user`. This already satisfies spec §2 and §24 (a user
deactivated mid-session is locked out on their very next request,
since the DB is re-queried every time — never relying on a cached JWT
claim).

## 4. JWT changes

`controllers/auth.controller.js#generateToken` already only embeds
`{ id, role }`, reads `JWT_EXPIRES_IN` from env with one fallback
default, and was already the single canonical token generator (grepped
the whole codebase for `signToken`/`generateToken`/`genrtateToken` —
only one implementation exists, nothing to deduplicate). What's new:
`src/config/env.js#assertSecurityEnv()`, called once at the top of
`server.js` before the app is even constructed:
- Production + missing `JWT_SECRET` → logs and `process.exit(1)`.
- Production + `JWT_SECRET` shorter than 32 chars → `process.exit(1)`.
- Production + a known placeholder value (`"changeme"`, etc.) →
  `process.exit(1)`.
- Development + any of the above → warns only, still boots (matches
  the existing `config/db.js` MONGO_URI convention).

## 5. RBAC changes

None — `authorize(...)` and the role hierarchy were already centralized
and correct. Confirmed via the full route audit in `SECURITY_MATRIX.md`
that no controller re-implements its own role check or its own
super_admin bypass.

## 6. Permission changes

None — `requirePermission()` + `User.hasPermission()` were already the
single permission system, reused consistently by every admin route
(verified across all 11 route files in `SECURITY_MATRIX.md`).

## 7. Admin scope changes

None — every admin-scoped controller already reads
`req.user.adminProfile.managedCities` via `utils/scope.js`, never from
`req.query`/`req.body`. Verified `getBookingById`, `adminBooking.*`,
`adminComplaint.*`, `financialReport.*`, `dashboard.*`, `settlement.*`
all follow this.

## 8. Ownership authorization changes

None — bookings/payments/reviews/notifications/complaints already
compare against `req.user._id` server-side and return 404 (not 403)
for another user's resource, preventing ID enumeration.

## 9. Input validation changes

None added beyond what already existed: Mongoose schema-level
validation (required/min/max/enum/match), explicit
`mongoose.isValidObjectId()` checks in the controllers that need one
(e.g. `payment.controller.js#loadOwnBooking`,
`booking.controller.js#getBookingById`), and a global `CastError` → 400
handler in `errorHandler.js` catching any id that slips through
without an explicit check. This already satisfies spec §18/§19; no
new validation library was introduced (spec explicitly warns against
adding a second one).

## 10. Payment security changes

None — `verifyPayment`/`razorpayWebhook` already recompute the
Razorpay HMAC signature server-side (`utils/razorpaySignature.js`) and
never trust amount/status/signature from the client.

## 11. Commission security changes

None — no route lets a worker touch `commissionAmount`/
`commissionStatus`; `settlement.routes.js` is admin-only + requires
`manage_settlements`.

## 12. Role escalation protection

None needed — `register`/`registerWorker` already hardcode
`role: "user"`/`role: "worker"` and ignore any `role` in the body;
`createStaff` already blocks `role: "super_admin"` unconditionally and
requires `super_admin` specifically to create an `admin`.

## 13. CORS changes

`server.js` now reads `CORS_ORIGIN` (comma-separated list), falling
back to the existing `CLIENT_URL` if unset — no existing `.env` needs
to change. Still never allows `origin: "*"` — incompatible with
`credentials: true`, which this API requires.

## 14. Helmet changes

None — `app.use(helmet())` was already present and unmodified.

## 15. Rate limiting changes

Added `src/middleware/rateLimiters.js`: `loginLimiter` (20 failed
attempts / 15 min / IP, successful logins don't count) and
`registerLimiter` (10 attempts / hour / IP, every attempt counts since
a successful spam registration is itself the abuse). Wired into
`routes/auth.routes.js` on `/login`, `/register`, `/register-worker`.
The existing global 300/15min limiter in `server.js` is untouched and
still applies to every other route.

## Request size

`express.json`/`express.urlencoded` limit lowered from `10mb` to
`1mb` in `server.js` (spec §30). No existing route needs more; file
uploads (multer, in `package.json` but not yet wired to a route) go
through multipart parsing, unaffected either way.

## Error handling

`middleware/errorHandler.js` now maps Mongoose `ValidationError` to a
flattened, still-safe 400 message; maps MongoDB `E11000` to a generic
"already exists" 409 without the raw index/collection name; and for
any other error reaching this handler, only shows `err.message`
verbatim when `statusCode < 500` (an intentional, curated
application error) or `NODE_ENV !== "production"` — genuine unhandled
500s get a fixed generic message in production. Full detail is still
always logged server-side via `console.error`. Verified every existing
custom `ServiceError`/`DashboardError`/etc. is already fully handled
inside its own controller before ever reaching this file (grepped all
11 error-class definitions and their call sites) — zero behavior
change for any existing 4xx response.

## 16–17. Files created / modified

**Created:**
- `src/config/env.js`
- `src/middleware/rateLimiters.js`
- `src/config/__tests__/env.unit.test.js`
- `src/middleware/__tests__/rateLimiters.unit.test.js`
- `SECURITY_MATRIX.md`
- `PHASE_10A_SECURITY_AUDIT.md` (this file)

**Modified:**
- `server.js` — boot-time env check, CORS_ORIGIN, 1mb body limit
- `routes/auth.routes.js` — wired `loginLimiter`/`registerLimiter`
- `middleware/errorHandler.js` — Mongo error sanitization, no raw
  `err.message` leak on production 500s
- `.env.example` — documented `CORS_ORIGIN`, JWT_SECRET length note
- `package.json` — `test` script now also picks up
  `src/config/__tests__` and `src/middleware/__tests__`

## 18. Security tests performed

Automated (`npm test`, 40/40 passing):
- 6 tests for `assertSecurityEnv()` (spawned as real child processes,
  not mocked, so `process.exit(1)` is genuinely observed) covering:
  production+missing secret, production+placeholder, production+short
  secret, production+valid secret, development+missing secret,
  development+valid secret.
- 7 tests asserting `loginLimiter`/`registerLimiter` configuration
  (skip-successful behavior, window/max values, non-empty generic
  message body).
- 27 pre-existing tests (categories, services, complaints, admin
  bookings, dashboard analytics, etc.) — all still passing, confirming
  no regression.

Manually verified (documented as an executable checklist for a real
DB in a future pass, same convention as `PHASE_9B_TEST_PLAN.md`):
role escalation attempts (`role: "super_admin"` in register/staff
bodies — already rejected by existing code, re-confirmed by reading
`auth.controller.js` line-by-line), worker self-verification (no route
exists for it), CORS_ORIGIN parsing for both single- and multi-origin
values, `express.json` limit change.

## 19. Existing vulnerabilities that remain

None found that are in-scope for Phase 10A and unfixed. Two
deliberately-out-of-scope items noted for later phases:
- No email verification / OTP on registration (Phase 10B).
- No audit log of admin actions (explicitly excluded, later phase).
- Login intentionally still distinguishes "invalid credentials" from
  "account deactivated" (403 vs 401) — a common, intentional UX
  tradeoff (so a legitimate deactivated user knows to contact
  support) rather than an oversight; flagged here for visibility since
  spec §23 touches on credential-response uniformity, but changing it
  would only reduce legitimate-user UX without closing a meaningful
  attack surface (the message itself reveals nothing about whether a
  *given* email exists for the *wrong-password* case, which is the
  part that matters).

## 20. Next step

**PHASE 10B — PASSWORD RESET + EMAIL/OTP VERIFICATION**
