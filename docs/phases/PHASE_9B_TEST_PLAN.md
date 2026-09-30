# Phase 9B — Test Plan

Automated, DB-free unit tests (pagination clamping, the filter
whitelist, `TERMINAL_STATUSES`, `ServiceError` shape) live in
`src/services/__tests__/adminBooking.service.unit.test.js` and run
with:

```
npm test
```

The scenarios below need a running MongoDB + seeded users/bookings and
are written as an executable checklist (curl-style), same convention
as `PHASE_9A_TEST_PLAN.md` — this project still has no test framework
or DB connection available in this sandbox (no jest/mocha/supertest in
package.json). Wire these into supertest + mongodb-memory-server as a
natural follow-up.

Assumes: a `user` token, a `worker` token (approved, available,
category `electrician`, city `Noida`), a second `worker2` token
(approved, available, category `electrician`, city `Noida`), an
`admin` token whose `adminProfile.managedCities` includes `Noida` and
whose `permissions` includes `manage_bookings`, an `admin2` token whose
`managedCities` is `["Ghaziabad"]` only (no overlap with `Noida`), and
a `super_admin` token — same fixtures every other `*.controller` test
in this codebase would need. Also assumes at least one existing
booking `B1` in Noida, category `electrician`, status `pending`,
already assigned to `worker` (bookings in this codebase are never
created without a worker — see `booking.controller.js#createBooking`).

---

**1. User accesses admin bookings.**
`GET /api/v1/admin/bookings` with a `user` token → `403` (role not
`admin`/`super_admin`, rejected by `authorize()` before the handler
runs).

**2. Worker accesses admin bookings.**
Same as #1 with a `worker` token → `403`.

**3. Admin with manage_bookings accesses allowed booking.**
`GET /api/v1/admin/bookings/:B1` with the `admin` token (managedCities
includes Noida, permissions includes `manage_bookings`) → `200`,
`booking._id === B1`.

**4. Admin without manage_bookings accesses booking.**
Same as #3 with an admin token whose `adminProfile.permissions` does
NOT include `manage_bookings` → `403 "Missing required permission:
'manage_bookings'"` (rejected by `requirePermission()` before the
handler runs).

**5. Admin accesses booking outside managedCities.**
`GET /api/v1/admin/bookings/:B1` with the `admin2` token
(`managedCities: ["Ghaziabad"]`, B1 is in Noida) → `403 "This booking
is outside your managed cities"`.

**6. Super Admin accesses any booking.**
Same as #5 with the `super_admin` token → `200` (no city restriction).

**7. Admin requests matching workers.**
`GET /api/v1/admin/bookings/:B1/matching-workers` with the `admin`
token → `200`, `workers` contains only workers with
`role: "worker"`, `isActive: true`,
`workerProfile.verificationStatus: "approved"`,
`workerProfile.isAvailable: true`, and `workerProfile.categories`
containing `"electrician"` (reuses Phase 8's
`services/workerMatching.service.js#findMatchingWorkers` — no second
ranking algorithm).

**8. Admin assigns incompatible worker.**
`PATCH /api/v1/admin/bookings/:B1/assign-worker` with
`{ workerId: <workerWithoutElectricianCategory> }` →
`400 "This worker does not offer the requested service/category"`.

**9. Admin assigns inactive worker.**
Same endpoint with `{ workerId: <isActive:false worker> }` →
`400 "This worker is not currently active"`.

**10. Admin assigns unverified worker.**
Same endpoint with
`{ workerId: <verificationStatus: "pending" worker> }` →
`400 "This worker is not yet approved to accept jobs"`.

**11. Worker assignment succeeds.**
`PATCH /api/v1/admin/bookings/:B1/assign-worker` with
`{ workerId: worker2._id }` (worker2 is approved/active/available/
electrician/Noida) → `200`, `booking.worker === worker2._id`,
response `message === "Worker reassigned"` (B1 already had `worker`
assigned, so this exercises the reassignment branch — see note below
on why assign and reassign are the same code path here).

**12. Customer receives notification.**
After #11, the customer (`B1.user`) has a new `Notification` document
with `type: "booking_assignment_updated"`, and (if connected) received
a `booking:assignment_updated` socket event on their `user:<id>` room.

**13. Worker receives notification.**
After #11, `worker2` has a new `Notification` document with
`type: "booking_worker_assigned"`, title `"New Booking Assigned"`, and
(if connected) received a `booking:worker_assigned` socket event on
their `worker:<id>` room.

**13b. Previous worker receives reassignment notification.**
After #11, the original `worker` has a new `Notification` document
with `type: "booking_reassigned"`, and (if connected) received a
`booking:reassigned` socket event on their `worker:<id>` room. This
does NOT fire on a first-time assignment (a booking that somehow has
no prior worker) — only on an actual worker change.

**14. Reassignment occurs.**
Re-run #11 a second time with a third worker (`worker3`) → `200`,
`booking.worker === worker3._id`, `worker2` now receives the
`booking:reassigned` notification (as the "previous worker" this
time), `worker3` receives `booking:worker_assigned`, customer receives
`booking:assignment_updated` again. Re-assigning the SAME worker
already on the booking (`{ workerId: booking.worker }`) →
`400 "This worker is already assigned to this booking"` (no-op, no
notifications sent).

**15. Admin attempts to mark payment successful.**
There is no field/route in `PATCH /api/v1/admin/bookings/:bookingId/
assign-worker` or `.../cancel` that accepts `paymentStatus`,
`totalAmount`, `transactionId`, or any commission field — both
endpoints only read `workerId` / `reason` off the request body
respectively (see `adminBooking.controller.js`). Sending
`{ workerId: worker2._id, paymentStatus: "paid" }` → `200`, but
`booking.paymentStatus` is unchanged (extra body fields are silently
ignored, never assigned to the document).

**16. Pagination works.**
`GET /api/v1/admin/bookings?limit=500` with the `admin` token → `200`,
`pagination.limit === 50` (hard-capped, never the client's raw `500`).
`GET /api/v1/admin/bookings` with no `page`/`limit` → `pagination.page
=== 1`, `pagination.limit === 20`.

**17. Search/filter works.**
`GET /api/v1/admin/bookings?search=<B1._id>` → `200`, `bookings`
contains exactly `B1` (ObjectId short-circuit path). `GET
/api/v1/admin/bookings?search=<customer's name>` → `bookings` contains
every booking belonging to a user/worker whose name matches (case-
insensitive). `GET /api/v1/admin/bookings?status=pending&city=Noida`
(admin scoped to Noida) → only pending Noida bookings returned; the
same query with `admin2` (scoped to Ghaziabad) → empty list, not an
error (scope filter naturally excludes everything).

---

## Additional scenarios covered beyond the original 17

**18. Terminal-status guard on assignment.**
`PATCH /api/v1/admin/bookings/:completedBookingId/assign-worker` with
a valid `workerId` → `409 "Cannot assign a worker to a booking in
'completed' state"`. Same for a `cancelled` or `rejected` booking.

**19. Terminal-status guard on cancel.**
`PATCH /api/v1/admin/bookings/:completedBookingId/cancel` → `409
"Cannot cancel a booking already in 'completed' state"`.

**20. Admin cancel does not touch payment state.**
Given a booking with `paymentStatus: "paid"`, `PATCH
/api/v1/admin/bookings/:id/cancel` → `200`, `booking.status ===
"cancelled"`, `booking.paymentStatus` is still `"paid"` (untouched —
no refund system exists yet, per spec section 21/23).

**21. Invalid booking id / worker id.**
`GET /api/v1/admin/bookings/not-an-object-id` → `400 "Invalid booking
id"`. `PATCH .../assign-worker` with `{ workerId: "not-an-object-id"
}` → `400 "Invalid workerId"`.

**22. Existing systems still function.**
Smoke-test after deploying this phase: `POST /api/v1/bookings`
(customer booking creation + auto-match), `PATCH /api/v1/bookings/:id/
accept|reject|start|complete|cancel` (worker/user lifecycle),
`GET /api/v1/bookings/eligible-workers`, `GET /api/v1/workers/search`,
`POST /api/v1/payments/*`, `GET /api/v1/settlements`,
`GET /api/v1/admin/financial/*`, `POST /api/v1/reviews`, and a live
Socket.IO connection receiving `booking:new` — all continue to behave
exactly as before Phase 9B (nothing in `booking.controller.js`,
`Payment.js`, `commission.service.js`, `workerMatching.service.js`, or
`sockets/index.js` was modified; `Booking.js` only gained one new
optional field + one new index, neither of which changes existing
query/validation behavior).
