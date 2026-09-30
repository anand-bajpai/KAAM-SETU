# Phase 9A — Test Plan

Automated, DB-free unit tests (slug generation + `ServiceError` shape)
live in `src/services/__tests__/*.unit.test.js` and run with:

```
npm test
```

The 10 scenarios below need a running MongoDB + seeded users and are
written as an executable checklist (curl-style) rather than committed
integration tests, since this project has no test framework or DB
connection available yet (no jest/mocha/supertest in package.json, no
test DB config). Wire these into supertest + mongodb-memory-server (or
a disposable Mongo instance) as a natural Phase 9B follow-up.

Assumes: a `user` token, a `worker` token, an `admin` token whose
`adminProfile.permissions` includes `manage_categories`/`manage_services`,
and a `super_admin` token — same fixtures every other *.controller
test in this codebase would need.

---

**1. User can list active services.**
`GET /api/v1/services` with no auth header → `200`, `services` contains
only rows with `isActive: true`.

**2. User cannot create service.**
`POST /api/v1/admin/services` with a `user` token → `403` (role not
`admin`/`super_admin`, rejected by `authorize()` before the handler
runs).

**3. Worker cannot create service.**
Same as #2 with a `worker` token → `403`.

**4. Admin can create service if permission exists.**
`POST /api/v1/admin/services` with an admin token that has
`manage_services` in `adminProfile.permissions`, body
`{ name, description, category: <validCategoryId>, basePrice: 500 }`
→ `201`, `service.createdBy` equals that admin's `_id` (never the
client's, even if the client tries to send `createdBy` in the body).

**5. Super Admin can create service.**
Same as #4 with a `super_admin` token and NO `manage_services` entry
on their profile (they don't have `adminProfile` at all) → `201`
(`authorize()`/`hasPermission()` always pass super_admin regardless of
`adminProfile.permissions`).

**6. Duplicate slug rejected.**
Create a service named "Ceiling Fan Repair" (slug `ceiling-fan-repair`),
then `POST` again with the same name (or a name that slugifies to the
same value, e.g. "Ceiling   Fan   Repair") → `409 "A service with this
name already exists"`.

**7. Deactivated service disappears from user list.**
`PATCH /api/v1/admin/services/:id/status` with `{ isActive: false }` as
admin → `200`. Then `GET /api/v1/services` with no auth → the service
is absent. `GET /api/v1/admin/services` (admin, no `isActive` filter)
still returns it with `isActive: false`.

**8. Existing bookings remain intact.**
Create a booking (existing booking flow, untouched by Phase 9A) that
references a category by name, then deactivate the corresponding
Category/Service row → the booking document is unchanged (no cascade,
no hard delete anywhere in `category.service.js` / `service.service.js`
— confirm via `Booking.findById(bookingId)` before and after).

**9. Admin permission is enforced.**
An admin whose `adminProfile.permissions` does NOT include
`manage_services` calls `POST /api/v1/admin/services` → `403 "Missing
required permission: 'manage_services'"` (from `requirePermission()`).
Same check with `manage_categories` against the category admin routes.

**10. Invalid base price rejected.**
`POST /api/v1/admin/services` with `basePrice: -10` → `400 "basePrice
must be >= 0"`. Also cover `basePrice` missing/non-numeric → `400
"basePrice is required and must be a number"`.

---

### Category-side equivalents (implied by the same 10 cases, category flavor)

- Public `GET /api/v1/categories` → active only.
- `POST /api/v1/admin/categories` as user/worker → `403`.
- Duplicate category name/slug → `409`.
- `PATCH /api/v1/admin/categories/:id/status` deactivate → category
  drops out of the public list and out of the "create service" category
  picker's *active* set, but remains fetchable via
  `GET /api/v1/admin/categories/:id` for editing/reactivation.
