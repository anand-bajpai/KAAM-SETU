# Phase 18 — P0 Worker Privacy Fix

Source of truth: `PHASE_17_DEEP_SECURITY_ARCHITECTURE_AUDIT.md`, finding **P0-1**.
Scope: the smallest change that stops the unauthenticated public listing and the customer detail
endpoint from returning worker private data, plus the cache changes needed so that stale cached
responses cannot keep exposing it. No refactoring, no new features, no change to staff or self-view
behaviour.

## 1. Root cause

Two endpoints selected the entire `workerProfile` subdocument instead of an explicit allow-list:

| Endpoint | Auth | Code before | Effect |
|---|---|---|---|
| `GET /api/v1/workers/public` | none | `User.find(filter).select("name workerProfile")` (`worker.controller.js` line 197) | any internet client received every approved, available worker's `address`, GPS `location`, `verifiedBy`, `verifiedAt`, `rejectionReason`, `bio`, `skills`, `experience`, `profileImage` |
| `GET /api/v1/workers/:id` (customer branch) | logged-in `user` | `.select("name workerProfile")` (line 313) | any customer received the same fields for any approved worker |

The safe allow-list already existed (`PUBLIC_PROJECTION`, `services/workerSearch.service.js`) and was used
by `/search`, `/match`, and `/profile/:id`. Those endpoints were never affected. The defect was that the two
older endpoints did not use it.

The listing's response was also cached (`workers:public:<city>:<category>`, 30 s), so a cache hit replayed the
private fields even after a query fix. This is why the cache is part of the fix.

## 2. Files changed

| File | Change |
|---|---|
| `backend/src/services/workerSearch.service.js` | `PUBLIC_PROJECTION` is now exported, with a comment listing the excluded fields. Contents unchanged. |
| `backend/src/controllers/worker.controller.js` | `listPublicWorkers` selects `workerSearchService.PUBLIC_PROJECTION`. The customer branch of `getWorkerById` selects the same. Self-view, admin branch, and all other handlers are unchanged. |
| `backend/src/constants/cacheKeys.js` | Namespace moved from `workers:public:` to `workers:public-v2:`. Invalidation pattern changed to `workers:public*:*`, which matches both namespaces and keeps the existing rule that every pattern ends in `:*`. |
| `backend/src/__integration_tests__/workerPrivacy.integration.test.js` | **New.** 16 tests on serialized HTTP responses from the real worker router and real `protect`/`authorize` middleware, with sentinel values in every private field. |
| `backend/src/__integration_tests__/workerPublicCache.integration.test.js` | **New.** 4 tests against a local test Redis: legacy entries are never served, current entries are clean, TTL is bounded, invalidation removes both namespaces. |
| `backend/src/__integration_tests__/support/useTestRedis.js` | **New.** Points the app at `REDIS_TEST_URL` and refuses non-local hosts. |

No frontend file changed (see §6 for why none needed to).

## 3. Response-field verification (before / after)

Measured from serialized HTTP responses, not from mock arguments.

**`GET /api/v1/workers/public`, unauthenticated, one approved available worker**

| | Top-level keys | `workerProfile` keys | Private values present |
|---|---|---|---|
| Before | `_id`, `name`, `workerProfile` | `address`, `bio`, `categories`, `city`, `completedJobs`, `experience`, `isAvailable`, `location`, `profileImage`, `rating`, `rejectionReason`, `reviewCount`, `skills`, `verificationStatus`, `verifiedAt`, `verifiedBy` | 11 sentinels, including the admin's user id |
| After | `_id`, `name`, `workerProfile` | `categories`, `city`, `rating`, `reviewCount`, `completedJobs`, `isAvailable`, `verificationStatus` | none |

**`GET /api/v1/workers/:id`, customer, approved worker**: the same before/after change in `workerProfile`.

**Unchanged, verified by test:** `GET /workers/profile/:id`, `/search`, `/match` (already safe, no change in output);
`GET /workers/:id` for the worker themselves (still returns their own `rejectionReason`); admin in managed city
(still returns the full staff profile, as before).

## 4. Regression tests and actual results

Commands and results (run in this phase, on the final code):

```
cd backend && npm test                                     # clean env, NODE_ENV=test
  tests 377 · pass 377 · fail 0 · skipped 0

cd backend && MONGO_TEST_URI=<test db> node --test src/__integration_tests__/workerPrivacy.integration.test.js
  tests 16 · pass 16 · fail 0

cd backend && MONGO_TEST_URI=<test db> REDIS_TEST_URL=redis://127.0.0.1:6379/15 \
  node --test src/__integration_tests__/workerPublicCache.integration.test.js
  tests 4 · pass 4 · fail 0

cd backend && REDIS_URL=redis://127.0.0.1:6379/0 REDIS_TEST_URL=redis://127.0.0.1:6379/15 \
  MONGO_TEST_URI=<test db> npm run test:integration
  tests 63 · pass 62 · fail 0 · skipped 1
  skipped: parallel OTP burst (needs real MongoDB, MONGO_CONCURRENCY_TESTS=1)

cd frontend && npm run lint      # 0 errors, 18 warnings (unchanged)
cd frontend && npm run build     # passes, built in 11.21 s
```

### Proof the tests catch the defect

Run against the unfixed code, before any change:

| Suite | Before fix | After fix |
|---|---|---|
| Privacy, 16 tests | **13 pass, 3 fail** — unauthenticated listing leaked 11 private values; listing exposed 16 `workerProfile` keys; customer detail leaked the same fields | 16 / 16 |
| Cache, 4 tests | **2 pass, 2 fail** — stale pre-deploy entry served with a private address; current cache entry held the address | 4 / 4 |

The 3 privacy failures were exactly the three confirmed leaks; no test failed for an unrelated reason once the
environment was fixed (see §7).

### Regressions found and fixed during the work

1. Unit test `CacheKeys.*Pattern ends with a wildcard suitable for SCAN` failed after the first pattern change
   (`workers:public*` does not end in `:*`). Fixed by using `workers:public*:*`, which still covers both
   namespaces. The existing test was **not** edited.
2. The profile endpoint returned HTTP 500 under the local MongoDB stand-in because it uses `$avg` inside
   `$group`, which that stand-in does not implement. The profile test stubs only `Review.aggregate` to an
   empty result, so the worker-field privacy assertions can run. This is a limitation of the test environment,
   not of the fix. The rating calculation itself is not tested by this phase, and real MongoDB supports the
   operator.

### Coverage gaps that remain

- The privacy suite runs the real router and middleware, but against a MongoDB stand-in. Index behaviour
  (2dsphere, partial unique) is not exercised.
- No test covers a deployment in which old and new instances run side by side. See §5.
- The cache-invalidation test calls `deleteByPattern` directly. The three transitions that call
  `invalidatePublicWorkerCache()` (verify, reject, suspend) are not separately exercised.

## 5. Cache: keys, invalidation, and stale-data guarantee

Every cache key used by the public worker listing:

| Key | Written by | Read by | TTL | Invalidated by |
|---|---|---|---|---|
| `kaamsetu:workers:public-v2:<city>:<category>` (`_` for empty) | `listPublicWorkers` | `listPublicWorkers` | 30 s | `invalidatePublicWorkerCache()` on verify, reject, and suspend |
| `kaamsetu:workers:public:<city>:<category>` (legacy, private shape) | previous code only | nothing after this change | ≤ 30 s | pattern `workers:public*:*` |

Pattern-based invalidation uses `deleteByPattern()` (SCAN-based). Search and profile endpoints are not cached.

Guarantees after this change:

1. **New code never reads a legacy entry.** The read path uses only the `workers:public-v2:` namespace. This
   does not depend on invalidation succeeding.
2. **Invalidation covers both namespaces.** The pattern `workers:public*:*` matches `workers:public:…` and
   `workers:public-v2:…`.
3. **Legacy entries expire on their own within 30 s.** No entry is written with a longer TTL.
4. **Invalidation can fail silently.** `deleteByPattern()` returns 0 on any Redis error. Guarantee 1 is why the
   system is still safe in that case.

Limits to be aware of:

- **Old instances during rollout.** Instances still running the previous code serve the previous response
  directly from the database and write legacy-namespace entries. The window closes when the last old instance
  stops. Deploy the new version to all instances in one rollout, and do not leave old instances running.
- **Not a flush.** No Redis key outside `workers:public*:*` was touched, and no production Redis was flushed or
  modified in this phase.
- **Optional one-off clean-up** after deploy: `SCAN` and delete `kaamsetu:workers:public*:*` with
  authorisation. It is not required for safety, because of guarantees 1 and 3.
- **Pre-existing invalidation gap, unchanged.** Worker availability toggles (`PATCH /workers/me/availability`)
  and profile edits (`PATCH /workers/me`) do not call the invalidation helper. Listings can therefore lag by up
  to 30 s. This is not privacy-related after the fix, because the content is now public-safe.

## 6. Frontend consumers and compatibility

Checked by reading every frontend call site (`frontend/src`):

- `/workers/public`: **no caller** in the frontend.
- `GET /workers/:id` (customer branch): **no caller** in the frontend.
- `/workers/search`, `/workers/match`, `/workers/profile/:id`: used by `services/workerService.js`, the
  worker search page, the public profile page, and the profile panel. They use `toPublicWorker()` and were
  not changed.
- `FeaturedWorkers` on the homepage is hard-coded and makes no API call. An earlier grep that suggested
  otherwise was a false positive.

Compatibility issues:

1. **Removed fields on two endpoints.** `address`, `location`, `verifiedBy`, `verifiedAt`, `rejectionReason`,
   `bio`, `skills`, `experience`, and `profileImage` are no longer returned by `/workers/public` or by the customer
   branch of `/workers/:id`. The response envelope (`success`, `count`, `workers`, `_id`, `name`, `workerProfile`)
   is unchanged. Any external client that reads those fields will stop receiving them. No such client is known
   to exist in this repository.
2. **Product decision on public bio, skills, experience, and profile photo.** These were effectively public
   before (on the listing). They are now excluded because the allow-list does not contain them. If the product
   wants them public, add them to `PUBLIC_PROJECTION` explicitly and update the privacy test's allow-list. Do not
   add them silently.
3. **`verificationStatus` remains public** on listings, since it is in the allow-list. Every listed worker is
   approved, so the value is always `approved`.
4. **Cold cache after deploy.** The first request per city/category combination after deploy is a database read.
   At a 30 s TTL this is a small, one-time cost.

## 7. Environment notes (not product defects)

- The local MongoDB and Redis stand-ins stopped between turns. Each run was preceded by a restart and a health
  check. Results were not taken from any run that had a failed connection.
- The local MongoDB stand-in is FerretDB on a PostgreSQL 16 backend. It does not implement `$avg` in `$group`
  (see §4) and does not enforce partial unique or `2dsphere` indexes. Concurrency properties are not verified
  here.

## 8. Outstanding actions outside this phase

- Deploy with the rollout rule in §5, and confirm after deploy with a read-only check (for example, GET
  `/api/v1/workers/public` and confirm that no `workerProfile` key other than the seven allowed ones appears).
  Do not print personal data in any verification.
- Product decision on §6, item 2.
- The credential incident is handled separately: see `docs/security/CREDENTIAL_EXPOSURE_CHECKLIST.md`.
  This fix does not rotate or revoke any credential.

## 9. Status

- P0-1 (worker personal data exposed publicly and to customers): **fixed, verified by serialized-response tests
  on the final code.**
- Cache privacy: **guaranteed by the namespace change; verified by tests.**
- Deployment: **not performed in this phase.** No production system was touched.
- Phase 19 has not been started.

## 10. Correction (Phase 19 verification)

Phase 18's §3 and §4 covered only the worker endpoints. Re-verification in Phase 19 found two customer-facing paths
that still returned the same private data:

- booking responses (`GET /bookings/my`, `GET /bookings/:id`, `GET /bookings`) embedded the assigned worker's full
  `workerProfile`, and
- `GET /bookings/eligible-workers` returned full profiles and phone numbers of unassigned workers.

Both are fixed in Phase 19 (`bookingWorkerSelect` and the `findEligibleWorkers` select). The Phase 18 match test
also passed on an empty result, and it now asserts a non-empty result. See `PHASE_19_ADMIN_WORKER_ACCESS_FIX.md` §1.
