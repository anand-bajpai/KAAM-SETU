# Phase 9D — Test Plan

Automated, DB-free unit tests (analytics date-range resolution/
validation, `DashboardError` shape) live in
`src/services/__tests__/dashboard.service.unit.test.js` and run with:

```
npm test
```

The scenarios below need a running MongoDB + seeded users/bookings/
complaints/payments and are written as an executable checklist
(curl-style), same convention as `PHASE_9A_TEST_PLAN.md` /
`PHASE_9B_TEST_PLAN.md` — this project still has no test framework or
DB connection available in this sandbox (no jest/mocha/supertest in
package.json). Wire these into supertest + mongodb-memory-server as a
natural follow-up.

Assumes: a `user` token, a `worker` token (approved, available, Noida),
an `admin` token whose `adminProfile.managedCities` is `["Noida"]` and
whose `permissions` includes `view_dashboard`, an `admin2` token with
the SAME managedCities but whose `permissions` does NOT include
`view_dashboard`, a `super_admin` token, plus at least: one Noida
booking `B1` (status `completed`, with a `paid` online Payment), one
Noida booking `B2` (status `pending`, created today), one Ghaziabad
booking `B3` (status `completed`, with a `paid` cash Payment whose
`commissionStatus` is `due`), one Noida complaint `C1` (status `open`,
priority `high`), and one review on `B1` (rating `5`) — same fixture
shape every other admin-scoped test file in this codebase assumes.

---

**1. User accesses the admin dashboard.**
`GET /api/v1/admin/dashboard` with a `user` token → `403` (role not
`admin`/`super_admin`, rejected by `authorize()` before the handler
runs).

**2. Worker accesses the admin dashboard.**
Same as #1 with a `worker` token → `403`.

**3. Admin with view_dashboard accesses the dashboard.**
`GET /api/v1/admin/dashboard` with the `admin` token → `200`,
`stats.scope === "city"`.

**4. Admin without view_dashboard accesses the dashboard.**
Same as #3 with the `admin2` token → `403 "Missing required
permission: 'view_dashboard'"` (rejected by `requirePermission()`
before the handler runs).

**5. Admin with managedCities = ["Noida"] sees only Noida data.**
`GET /api/v1/admin/dashboard` with the `admin` token → `stats.bookings`
counts reflect only `B1`/`B2` (Noida) — `B3` (Ghaziabad) is excluded
from every count, including `stats.commission.pending` (which must NOT
include B3's due commission).

**6. Super Admin sees global data.**
`GET /api/v1/admin/dashboard` with the `super_admin` token → `200`,
`stats.scope === "global"`, `stats.bookings` counts include `B1`, `B2`,
AND `B3`; response additionally includes `stats.admins.total` and
`stats.services`.

**7. Dashboard booking count matches the database.**
`stats.bookings.completed` for the `admin` token equals
`Booking.countDocuments({ city: "Noida", status: "completed" })` run
directly against the database.

**8. Completed booking count matches the existing booking API.**
`stats.bookings.completed` (admin token) equals the count of
`completed` bookings returned by the existing `GET /admin/bookings?
status=completed&city=Noida` endpoint (Phase 9B) for the same admin.

**9. Revenue only includes valid successful payments.**
`GET /api/v1/admin/analytics` (super_admin token) →
`payments.amountByStatus.paid` includes B1's and B3's paid amounts but
excludes any `failed`/`cancelled`/`refunded`/`pending` Payment amount
— cross-check against `Payment.aggregate` directly.

**10. Commission matches the existing commission service.**
`analytics.commission.due` (super_admin token) equals
`current.commissionDue` from `GET /admin/financial/overview` (Phase
5B-4) for the same actor/date-window — the two must never disagree
since `getAnalytics` reuses `getFinancialOverview` internally.

**11. Complaint count matches Phase 9C data.**
`stats.complaints.open` (admin token) equals
`Complaint.countDocuments({ city: "Noida", status: "open" })`, and
includes `C1`.

**12. Empty date range.**
`GET /api/v1/admin/analytics?range=7d` for an admin with zero bookings/
complaints/payments in the window → `200`, every `byStatus`/`trend`/
`top` array is present but empty/zeroed, no 500.

**13. Invalid range.**
`GET /api/v1/admin/analytics?range=1y` → `400 "range must be one of:
7d, 30d"`.

**14. Large/unreasonable custom date range.**
`GET /api/v1/admin/analytics?from=2020-01-01&to=2026-08-14` (a
~2418-day span) → `400 "Custom date range cannot exceed 90 days"`.

**15. Admin scope cannot be widened by the client.**
`GET /api/v1/admin/dashboard` with the `admin` token (managedCities
`["Noida"]`) — no request body/query param can add Ghaziabad to the
response; the service reads scope exclusively from
`req.user.adminProfile.managedCities`, never from the request.

**16. Dashboard is read-only.**
Every route in `routes/dashboard.routes.js` is a `GET` — attempting
`POST /api/v1/admin/dashboard` → `404` (no route registered); nothing
in `dashboard.service.js` calls `.save()`/`.updateOne()`/`.create()`.

**17. City analytics only appears for super_admin.**
`GET /api/v1/admin/analytics` with the `admin` token → response has NO
`cityAnalytics` key. Same call with the `super_admin` token →
`analytics.cityAnalytics.bookingsByCity` includes both `Noida` and
`Ghaziabad`.

**18. Worker analytics counts match Phase 9A/9B worker data.**
`analytics.workers.counts.approved` (admin token) equals the count of
`workerProfile.verificationStatus === "approved"` workers with
`workerProfile.city === "Noida"` — cross-check against the existing
`GET /admin/workers?city=Noida&verificationStatus=approved` listing.

**19. Review analytics reflects only visible reviews.**
Hide the review on `B1` via the existing Phase 7 moderate-review flow,
then `GET /api/v1/admin/analytics` → `analytics.reviews.reviewCount`
drops by 1 and `averageRating` recalculates — same `isVisible` filter
`services/review.service.js#recalculateWorkerRating` already uses.

**20. 401 for no token.**
`GET /api/v1/admin/dashboard` with no `Authorization` header → `401`.
