# PHASE 10C-2 — Audit Log API + Dashboard — Test Plan

This sandbox has no running MongoDB and no test framework beyond Node's
built-in `node --test` (see `package.json#scripts.test`). DB-free logic
(pagination clamping, whitelist filter building, date/ObjectId
validation, search-regex escaping) is covered by
`src/services/__tests__/auditLog.service.unit.test.js` and passes today
(`npm test`). Everything below needs a real MongoDB + seeded fixtures
and is documented here instead, same convention as
`PHASE_9A_TEST_PLAN.md`.

## Fixtures assumed below

- Cities: `Noida`, `Ghaziabad`, `Delhi`.
- `superAdmin` — role `super_admin`.
- `adminNoidaGzb` — role `admin`, `adminProfile.permissions: ["view_audit_logs"]`,
  `adminProfile.managedCities: ["Noida", "Ghaziabad"]`.
- `adminNoPermission` — role `admin`, `managedCities: ["Noida"]`, no
  `view_audit_logs` permission.
- `adminNoCities` — role `admin`, `view_audit_logs` permission,
  `managedCities: []`.
- `worker`, `user` — ordinary accounts.
- A handful of pre-existing AuditLog documents covering: `WORKER_APPROVED`
  (resourceType `User`, a Noida worker), `BOOKING_CREATED` (resourceType
  `Booking`, a Delhi booking), `COMPLAINT_RESOLVED` (resourceType
  `Complaint`, a Ghaziabad complaint), `SERVICE_UPDATED` (resourceType
  `Service`, global), `UNAUTHORIZED_ACCESS_ATTEMPT` (resourceType
  `System`), `PAYMENT_VERIFIED` (resourceType `Payment`, tied to a Noida
  booking), `SETTLEMENT_COMPLETED` (resourceType `CommissionSettlement`,
  tied to a Delhi booking).

## 1. Security tests (spec section 35)

| # | Scenario | Expected |
|---|----------|----------|
| 1 | `user` → `GET /admin/audit-logs` | 403 (blocked by `authorize("admin")`) |
| 2 | `worker` → `GET /admin/audit-logs` | 403 |
| 3 | `adminNoPermission` → `GET /admin/audit-logs` | 403 (`requirePermission("view_audit_logs")`) |
| 4 | `adminNoidaGzb` → `GET /admin/audit-logs` | 200, only logs whose resolved resource city is Noida/Ghaziabad, or resourceType Service/Category |
| 5 | `adminNoidaGzb` → any log tied to a Delhi resource | never appears in the list or is fetchable by id (403 on direct `GET /admin/audit-logs/:id`) |
| 6 | `superAdmin` → `GET /admin/audit-logs` | 200, every log across every city |
| 7 | `?page=-1` or `?page=abc` | treated as page 1 (no 500) |
| 8 | `?limit=500` | capped to 100 |
| 9 | `?actor=not-an-id` or `?resourceId=not-an-id` | 400 |
| 10 | `?dateFrom=not-a-date` or `?dateTo=not-a-date` | 400 |
| 11 | `?action[$ne]=null` or any bracket/operator-style query key | ignored — never reaches the Mongo filter (only whitelisted keys are read) |
| 12 | `adminNoidaGzb` → `GET /admin/audit-logs/:id` for a Delhi-scoped log's id | 403 |
| 13 | `GET /admin/audit-logs/:id` with a well-formed but nonexistent ObjectId | 404 |
| 14 | Inspect any returned log's `metadata` | never contains `password`, `otp`, any `*token*`, `*secret*`, `cvv`, card numbers, or auth headers/cookies |
| 15 | `adminNoCities` → `GET /admin/audit-logs` | 200, `logs: []`, `pagination.total: 0` for every non-exempt resourceType (Service/Category logs still visible) — fail-closed, matches `utils/scope.js#cityScopeFilter`'s existing convention |

## 2. Functional tests

| # | Scenario | Expected |
|---|----------|----------|
| 1 | `?action=WORKER_APPROVED` | only `WORKER_APPROVED` entries |
| 2 | `?actorRole=admin` | only entries with `actorRole: "admin"` |
| 3 | `?resourceType=Booking` | only Booking-resource entries |
| 4 | `?dateFrom=2026-08-01&dateTo=2026-08-15` | only entries with `createdAt` in that inclusive range |
| 5 | `?search=approved` | matches against `description`/`action`/`resourceType` only (case-insensitive) |
| 6 | Default request (no filters) | sorted `createdAt` DESC, `pagination.limit === 20` |
| 7 | `GET /admin/audit-logs/:id` for an in-scope log | returns exactly `{ id, actor, actorRole, action, resourceType, resourceId, description, metadata, createdAt }` — no `ipAddress`/`userAgent`/other internal fields |
| 8 | List item's `actor` field | `{ _id, name, role }` only — never a full `User` document (no `email`, no `adminProfile`, etc.) |

## 3. Frontend testing (spec section 36)

- Admin login → Admin dashboard → "Open audit logs →" → `/admin/audit-logs` renders, scoped message shown ("Restricted to audit events inside your managed cities.").
- Super Admin login → Super Admin dashboard → "Open audit logs →" → `/admin/audit-logs` renders, "Platform-wide" message shown.
- Filters (action/role/resource type/date range/search) each independently narrow the table and reset to page 1.
- Pagination Previous/Next disable correctly at the first/last page; "Page X of Y (N total)" matches the backend response.
- Clicking "View" opens the detail overlay, fetches `GET /admin/audit-logs/:id`, and renders actor/role/action/resource/description/timestamp/metadata.
- Empty filter result set shows "No audit activity found." (not treated as an error).
- Simulated 403 from the list endpoint shows "You do not have permission to view audit logs."; a 403 from the detail endpoint shows the equivalent message inside the overlay instead of a stack trace.
- An admin without `view_audit_logs` never sees the "Audit logs" link on `AdminDashboard.jsx` (nav is permission-gated, spec section 30) — and even if they navigated to `/admin/audit-logs` directly, the backend still returns 403 (nav hiding is UX only, per spec section 30).

## 4. Regression (spec section 37)

Re-run `npm test` in `backend/` (80/80 passing as of this phase) and
smoke-test the following flows unaffected by this phase's changes:
auth/registration/OTP/password reset, RBAC/permissions, worker
verification, bookings, payments/cash, commission/settlement, reviews,
complaints, notifications, Socket.IO, dashboard/analytics. This phase
only *added* `view_audit_logs` to `ADMIN_PERMISSIONS` (additive, does
not remove/rename any existing permission) and added new
routes/controllers/service functions — no existing route, controller,
service, or model behavior was modified.
