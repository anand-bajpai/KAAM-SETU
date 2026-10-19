# Phase 19 — Admin Worker Access-Control Fix

Continues from Phase 18. This phase first re-verified Phase 18 against the code and tests, found that it was
incomplete, and completed it before fixing the Phase 19 finding.

## 1. Phase 18 verification

Phase 18 was checked by re-running its suites and by reading every route that returns worker data.

| Check | Result |
|---|---|
| `GET /workers/public` (unauthenticated) | Privacy-safe. Verified by serialized responses. |
| `GET /workers/:id`, customer branch | Privacy-safe. |
| `GET /workers/:id`, worker self-view | Still returns the worker's own `rejectionReason`. |
| `GET /workers/profile/:id`, `/search`, `/match` | Privacy-safe. `/match` builds its own explicit allow-list. |
| Phase 18 privacy suite | 16 / 16 pass, after a non-empty-result assertion was added to the match test. |
| Phase 18 cache suite | 4 / 4 pass. |

**Phase 18 was incomplete.** Its report (§3) covered the worker endpoints only. Two customer-facing paths
still exposed the same private data, and both were found and fixed in this phase:

1. **Booking responses embedded the worker's full profile.** `GET /bookings/my`, `GET /bookings/:id`, and
   `GET /bookings` selected `"name phone workerProfile"` for the worker, which includes `address`, GPS
   `location`, `verifiedBy`, `verifiedAt`, `rejectionReason`, `bio`, `skills`, `experience`, and `profileImage`.
   Any customer with a booking received these for the assigned worker.
2. **`GET /bookings/eligible-workers` (customer) returned full profiles and phone numbers** of every eligible
   unassigned worker in the category and city.

The Phase 18 match test also passed trivially on an empty result. A non-empty assertion now guards it.

## 2. Root cause

Two independent gaps:

- **Admin worker detail (Phase 19 finding).** `getWorkerById` checked city scope but not `manage_workers`, so an
  admin without the permission read the full staff profile. The worker list and stats endpoints do require the
  permission, so the two endpoints were inconsistent.
- **Worker data inside booking and eligibility responses (Phase 18 gap).** These endpoints selected the whole
  `workerProfile`, not the allow-list that `/workers/public` and `/workers/profile/:id` use.

## 3. Policy decided from the existing code and documentation

- `User.hasPermission()` returns true for `super_admin` and checks `adminProfile.permissions` for admins. The
  security matrix says `super_admin` is handled centrally, so no controller special-cases it.
- `SECURITY_MATRIX.md`, `GET /workers/:id`: "full profile only for self/managing-admin/super_admin; public-safe
  fields otherwise".
- The worker list and stats require `manage_workers`.

Resulting policy:

| Requester | Worker profile |
|---|---|
| super_admin | Full, unrestricted |
| admin with `manage_workers`, inside managed city | Full staff profile (unchanged) |
| admin with `manage_workers`, outside managed city | 403 (unchanged) |
| admin without `manage_workers`, inside city, approved and active worker | Public-safe fields only |
| admin without `manage_workers`, inside city, pending or inactive worker | 403, `Missing required permission: 'manage_workers'` |
| customer | Public-safe fields for approved workers, 404 otherwise |
| worker | Own full profile; other workers 403 (unchanged) |

**Decision to confirm.** The request said a non-permitted admin is "denied". I chose the documented behavior for
approved workers (public-safe fields, status 200) and denial (403) for pending or inactive workers. This matches
the matrix's "public-safe fields otherwise" and does not disclose the status of unapproved workers. If you want a
flat 403 for every non-permitted admin, change the single branch `if (!canViewStaffProfile)` in
`getWorkerById` to always return 403.

## 4. Files changed

| File | Change |
|---|---|
| `backend/src/controllers/worker.controller.js` | `getWorkerById` admin branch: gate on minimal fields, then apply the permission and city policy above. Self-view and customer branch unchanged. |
| `backend/src/controllers/booking.controller.js` | New exported `bookingWorkerSelect(requester)`. Used by `listMyBookings`, `listAllBookings`, and `getBookingById` to select the worker fields. `findEligibleWorkers` takes an optional `select`; the picker uses the public allow-list with no phone. The auto-assign path keeps its internal selection and never returns it. |
| `backend/SECURITY_MATRIX.md` | Rows for `GET /workers/:id` and booking `GET /:id` now state the implemented policy and mark the open booking gap. |
| `backend/src/__integration_tests__/workerAdminAccess.integration.test.js` | **New.** 26 tests over real HTTP, real middleware and routers, with sentinels in every private field. |
| `backend/src/__integration_tests__/workerPrivacy.integration.test.js` | The match test now asserts a non-empty result. No other change. |

No frontend file changed. The admin UI does not call `GET /workers/:id`. The booking UI reads only `name`, `phone`,
`rating`, and `completedJobs` from the embedded worker, and the eligible-worker picker reads only `name`, `rating`,
`completedJobs`, and `_id`, so all of these remain available.

## 5. Permission behavior before and after

Measured with HTTP status and the serialized body on synthetic data.

| Request | Before | After |
|---|---|---|
| Admin with `manage_workers`, in city, `GET /workers/:id` | 200 full | 200 full (unchanged) |
| Admin with `manage_workers`, out of city | 403 | 403 (unchanged) |
| Admin without `manage_workers`, in city, approved worker | **200 full (leak)** | 200 public-safe |
| Admin without `manage_workers`, in city, pending worker | **200 full (leak)** | 403 |
| Admin without `manage_workers`, `GET /workers` and `/workers/stats` | 403 | 403 (unchanged) |
| super_admin, pending worker or out of city | 200 full | 200 full (unchanged) |
| Customer, approved worker | 200 public | 200 public (unchanged) |
| Customer, pending worker | 404 | 404 (unchanged) |
| Worker, own profile | 200 full, including own rejection reason | 200 full (unchanged) |
| Worker, another worker's profile | 403 | 403 (unchanged) |
| Customer, `GET /bookings/my`, worker object | **full profile + phone** | public allow-list + phone |
| Customer, `GET /bookings/:id`, worker object | **full profile + phone** | public allow-list + phone |
| Customer, `GET /bookings/eligible-workers` | **full profile + phone for each worker** | public allow-list, no phone |
| Admin without `manage_workers`, `GET /bookings` and `/bookings/:id`, worker object | **full profile** | public allow-list + phone |
| Admin with `manage_workers`, `GET /bookings/:id`, worker object | full | full (unchanged) |
| Customer or admin hitting the other's endpoints | 403 | 403 (unchanged) |

## 6. Regression tests and results

Commands and results on the final code:

```
cd backend && MONGO_TEST_URI=<test db> node --test src/__integration_tests__/workerAdminAccess.integration.test.js
  tests 26 · pass 26 · fail 0 · skipped 0

cd backend && MONGO_TEST_URI=<test db> node --test src/__integration_tests__/workerPrivacy.integration.test.js
  tests 16 · pass 16 · fail 0

cd backend && REDIS_TEST_URL=redis://127.0.0.1:6379/15 MONGO_TEST_URI=<test db> node --test src/__integration_tests__/workerPublicCache.integration.test.js
  tests 4 · pass 4 · fail 0

cd backend && REDIS_URL=redis://127.0.0.1:6379/0 REDIS_TEST_URL=redis://127.0.0.1:6379/15 MONGO_TEST_URI=<test db> npm run test:integration
  tests 89 · pass 88 · fail 0 · skipped 1 (parallel OTP burst, needs real MongoDB)

cd backend && npm test   (clean environment, NODE_ENV=test)
  tests 377 · pass 377 · fail 0 · skipped 0

cd frontend && npm run lint   -> 0 errors, 18 warnings (unchanged)
cd frontend && npm run build  -> passes, built in 11.09 s
```

**Before the fix**, against the unfixed code: the Phase 19 suite passed 19 and failed 7. The failures were 2a and
2b (admin without the permission received the full profile) and 8a, 8b, 8c, 8e, 8f (booking and eligible-worker
leaks). Each failure showed the sensitive value in the response, and each was a real leak.

Other notes:
- Test 7b (public profile) initially returned 500. This was the local FerretDB limitation for `$avg` in
  `$group`, which is also documented in Phase 18. Only `Review.aggregate` is stubbed, and the worker-field
  assertions are not affected.
- No existing test was weakened. The unit suite needed no change.

## 7. Remaining security findings and blockers

| # | Finding | Severity | Status |
|---|---|---|---|
| R1 | `GET /bookings/:id` admin branch checks city scope only, not `manage_bookings`. An admin without the permission can read booking detail in their city (customer name, phone, address, and so on). Same class as Phase 19. | P1 | **Open.** Needs approval, since it changes admin booking access. |
| R2 | Admins with `manage_workers` still receive the full staff profile inside booking responses. This is the intended staff view, but it should be confirmed as necessary for dispatch. | P2 | Policy confirmation |
| R3 | After assignment, the customer sees the worker's phone number (the booking UI displays it). This is a product decision. It was kept because the UI depends on it. | P2 | Product decision |
| R4 | Admins who held only `verify_workers` could previously read full worker profiles. They can no longer do so. This is a deliberate narrowing, and the UI does not call that route. | Info | Confirm the policy |
| R5 | An admin outside the city gets 403, and a nonexistent ID gets 404. The difference lets an admin confirm that a worker ID exists. | P3 | Pre-existing |
| R6 | The 403 from the new pending-worker denial does not write an `UNAUTHORIZED_ACCESS_ATTEMPT` audit entry, though `requirePermission` does. | P3 | Consistency |
| R7 | The local database stand-in does not implement `$avg` in `$group`, and it does not enforce partial unique or `2dsphere` indexes. Concurrency properties are not verified against real MongoDB. | Blocker for concurrency claims | Needs real MongoDB |
| R8 | The credential incident from Phase 17 and Phase 18 is still open. This phase did not rotate or revoke any credential, and did not rewrite history. | P0 | Owner action, see `docs/security/CREDENTIAL_EXPOSURE_CHECKLIST.md` |
| R9 | The frontend has no tests. | P2 | Open |

## 8. Status

- Phase 18: **completed** in this phase. Its report omitted booking and eligible-worker paths, and it has been corrected.
- Phase 19 finding (admin without `manage_workers`): **fixed** and covered by 26 real-HTTP tests.
- No Phase 20 work has been started.
