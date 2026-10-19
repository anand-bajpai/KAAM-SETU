# KaamSetu API — Security Matrix (Phase 10A)

Generated from a full read of every file in `src/routes/`. "Auth" =
requires a valid `Authorization: Bearer <token>` (`protect`
middleware). "Role" = roles `authorize(...)` accepts — `super_admin`
always passes every `authorize()` call regardless of what's listed
(see `middleware/auth.js`). "Permission" = the `adminProfile.permissions`
entry `requirePermission(...)` requires — `super_admin` always passes
every permission check too (`User.hasPermission()`). "Ownership/Scope"
= authorization enforced *inside* the controller/service beyond
role+permission (own resource, admin city scope, etc).

## `/api/v1/auth`

| Route | Auth | Role | Permission | Ownership/Scope |
|---|---|---|---|---|
| `POST /register` | No | — (creates `user` only; `role` in body ignored) | — | rate-limited: `registerLimiter` |
| `POST /register-worker` | No | — (creates `worker` only; starts `verificationStatus: pending`) | — | rate-limited: `registerLimiter` |
| `POST /login` | No | any existing role | — | rate-limited: `loginLimiter`; generic "Invalid email or password" (no user enumeration) |
| `GET /me` | Yes | any | — | always the caller's own record (`req.user._id`) |
| `POST /staff` | Yes | `admin`, `super_admin` | none required for `worker`/`user`, but see Ownership | `role:"admin"` requires `super_admin`; `role:"worker"`/`"user"` requires admin to hold `manage_workers`/`manage_users` respectively AND (for worker) the target city inside `managedCities`; `role:"super_admin"` always 403 — never creatable via API |

## `/api/v1/workers`

| Route | Auth | Role | Permission | Ownership/Scope |
|---|---|---|---|---|
| `GET /public` | No | — | — | approved workers only |
| `GET /search`, `GET /match`, `GET /profile/:id` | No | — | — | approved workers only |
| `GET /stats` | Yes | `admin` | `manage_workers` | — |
| `GET /` | Yes | `admin` | `manage_workers` | — |
| `PATCH /me/availability` | Yes | `worker` | — | self only (`req.user._id`); requires `verificationStatus: approved` |
| `PATCH /me` | Yes | `worker` | — | self only; whitelist-based (`SELF_EDITABLE_*_FIELDS`) — cannot touch `role`/`verificationStatus`/`rating`/etc |
| `GET /:id` | Yes | any | `manage_workers` for the full staff profile (admin); super_admin unrestricted | self: full profile incl. own rejection reason; super_admin: full; admin with `manage_workers` inside managed city: full; other admin inside city: public-safe fields for approved+active workers, 403 otherwise; customer and other workers: public-safe fields for approved workers, 404 otherwise; admin outside city: 403 (Phase 19) |
| `PATCH /:id/verification`, `/:id/verify`, `/:id/reject`, `/:id/suspend` | Yes | `admin` | `verify_workers` | worker cannot self-verify (no route exists for it); state-machine-validated transitions |

## `/api/v1/bookings`

| Route | Auth | Role | Permission | Ownership/Scope |
|---|---|---|---|---|
| `POST /` | Yes | `user` | — | booking created for `req.user._id` |
| `GET /my` | Yes | `user` | — | own bookings only |
| `GET /eligible-workers` | Yes | `user` | — | — |
| `PATCH /:id/cancel` | Yes | `user` | — | own booking only |
| `GET /assigned` | Yes | `worker` | — | own assigned bookings only |
| `PATCH /:id/accept`,`/reject`,`/start`,`/complete` | Yes | `worker`, `admin` | — | worker: own assigned booking only |
| `GET /stats` | Yes | `admin` | `manage_bookings` | — |
| `GET /` | Yes | `admin` | `manage_bookings` | — |
| `GET /:id` | Yes | any | — | user: own only (404 if not); worker: assigned only (404 if not); admin: city scope (403 if outside); super_admin: unrestricted. Embedded `worker` (Phase 18/19): public-safe fields plus `phone` for booking parties and admins without `manage_workers`; full staff profile only for super_admin and admins with `manage_workers`. OPEN: the admin branch checks city only, not `manage_bookings` (see PHASE_19 report) |

## `/api/v1/admin/bookings` (Phase 9B)

Router-level: `protect` + `authorize("admin")` + `requirePermission("manage_bookings")` on every route below.

| Route | Ownership/Scope |
|---|---|
| `GET /`, `GET /:bookingId`, `GET /:bookingId/matching-workers` | admin: `cityScopeFilter`/`canManageCity` restricts to `managedCities`; super_admin: global |
| `PATCH /:bookingId/assign-worker`, `PATCH /:bookingId/cancel` | same city scope |

## `/api/v1/reviews`

| Route | Auth | Role | Permission | Ownership/Scope |
|---|---|---|---|---|
| `GET /worker/:workerId/summary`, `GET /worker/:workerId` | No | — | — | visible reviews only |
| `POST /` | Yes | `user` | — | must own the completed booking being reviewed |
| `GET /me`, `GET /my` | Yes | `user` | — | own reviews only |
| `PATCH /:reviewId` | Yes | `user` | — | own review only |
| `PATCH /:reviewId/moderate` | Yes | `admin`, `super_admin` | — | admin scope = reviewed worker's city |

## `/api/v1/notifications`

Router-level: `protect` on every route. No route accepts a recipient/user id from the client — every query/mutation is scoped to `req.user` inside the controller. User A can never read or mark-read User B's notifications.

## `/api/v1/payments`

| Route | Auth | Role | Permission | Ownership/Scope |
|---|---|---|---|---|
| `POST /webhook` | No (Razorpay HMAC signature instead) | — | — | signature-verified, not user-authenticated |
| `POST /create-order`, `POST /verify` | Yes | `user` | — | own booking only; Razorpay signature re-verified server-side, amount/status never trusted from client |
| `GET /my` | Yes | `user`, `worker` | — | own payments only |
| `PATCH /:paymentId/cash-collected` | Yes | `worker` | — | own assigned booking's payment only |
| `GET /booking/:bookingId`, `GET /:id` | Yes | any | — | enforced inside controller: own payment / assigned booking / city-scoped admin / super_admin |

## `/api/v1/earnings` (Phase 5B-2)

Router-level: `protect` + `authorize("worker")` on every route. No admin/public access. `GET /me`, `GET /history` always scoped to `req.user._id` — a worker can never view another worker's earnings.

## `/api/v1/settlements` (Phase 5B-3)

Router-level: `protect` + `authorize("admin")` + `requirePermission("manage_settlements")`. Workers cannot mark their own commission settled — no such route exists for `worker`. Admin city scope enforced inside `settlement.service.js` against the payment's booking city.

## `/api/v1/admin/financial` (Phase 5B-4)

Router-level: `protect` + `authorize("admin")` + `requirePermission("view_financial_reports")`. Every route is `GET` — read-only, never mutates a Payment/CommissionSettlement. Admin city scope applied throughout; `platform` block only populated for `super_admin`.

## `/api/v1/categories`, `/api/v1/services`

Public, read-only, active-only records. No login required.

## `/api/v1/admin/categories`, `/api/v1/admin/services` (Phase 9A)

Router-level: `protect` + `authorize("admin","super_admin")` + `requirePermission("manage_categories")` / `requirePermission("manage_services")`. Not city-scoped — catalog is platform-global by design.

## `/api/v1/complaints` (Phase 9C)

Router-level: `protect` + `authorize("user","worker")`. `POST /`, `GET /me`, `GET /:complaintId` all ownership-checked inside `complaint.service.js` against the caller's own bookings — never trusts a `userId`/`workerId` from the request.

## `/api/v1/admin/complaints` (Phase 9C)

Router-level: `protect` + `authorize("admin")` + `requirePermission("manage_complaints")`. Admin city scope via `cityScopeFilter(actingUser, "city")` on the complaint's own (denormalized) `city` field; super_admin global.

## `/api/v1/admin/dashboard`, `/api/v1/admin/analytics` (Phase 9D)

Router-level: `protect` + `authorize("admin")` + `requirePermission("view_dashboard")`. Every route `GET` — read-only. Admin: city-scoped (`cityScopeFilter`); super_admin: global (`stats.scope`/`analytics.cityAnalytics` reflect this). Backend decides scope from `req.user` only — nothing is accepted from the client to widen it.

---

## Cross-cutting rules that apply to every route above

1. **Role is never trusted from the client.** `authorize()` reads only `req.user.role`, loaded fresh from the DB on every request by `protect` — never from the JWT payload's `role` claim being taken at face value for anything beyond the initial `User.findById` lookup, and never from `req.body`/`req.query`.
2. **Admin city scope is never trusted from the client.** Every city-scoped query uses `req.user.adminProfile.managedCities` via `utils/scope.js#cityScopeFilter`/`canManageCity` — never `req.body.city`/`req.query.city`.
3. **Ownership is never trusted from the client.** Every "my own X" check compares against `req.user._id`, loaded server-side — never a `userId`/`workerId` field accepted from the request body.
4. **super_admin bypass is centralized.** Implemented once in `authorize()` and `User.hasPermission()` — no controller re-implements a super_admin special case.
5. **Financial mutations stay inside their own service.** Dashboard/report endpoints are read-only; commission/settlement state changes only happen through `settlement.service.js`/`commission.service.js`, gated by `manage_settlements`.
