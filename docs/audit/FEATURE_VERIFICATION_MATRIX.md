# KaamSetu — Verification of the 25 Owner Checklist Items (Phase 2)

Owner confirmations are treated as claims. Each item below was checked against source code, route
authorization, and the test suites that were actually executed on this working tree (see
`BASELINE_AUDIT.md` §2 for the run record).

**Status key:** VERIFIED = an executed test passes and the implementation was read · PARTIALLY VERIFIED =
some parts are tested, others are not · FAILED = a defect or a missing feature was found · UNVERIFIED = no
executed evidence exists (code may exist) · NOT APPLICABLE = not used in this architecture.

## Summary

| # | Item | Status | Risk | Summary |
|---|---|---|---|---|
| 1 | Guest service search and location selection | PARTIALLY VERIFIED | P2 | Public search works; location is city only, no PIN or locality |
| 2 | Booking state preserved after login or registration | PARTIALLY VERIFIED | P1 | Draft restored after reload and cleared after booking (browser-tested); login and registration round-trip not tested |
| 3 | Service categories and worker eligibility consistent | PARTIALLY VERIFIED | P2 | Eligibility filter tested; category canonicalisation not tested end to end |
| 4 | Booking status transitions and cancellation | PARTIALLY VERIFIED | P2 | Race-guarded transitions tested; no full transition-matrix test |
| 5 | Booking details expose payment, review, complaint actions | VERIFIED | P2 | Browser-checked: status, payment status, complaint link, cancel gated by status, review form for completed bookings (submit and confirmation checked; duplicate refused by the server) |
| 6 | Pending or unapproved workers cannot accept jobs | UNVERIFIED | P1 | Server gate exists (`booking.controller.js:533`); no test asserts the refusal |
| 7 | Approved workers receive valid eligible requests | PARTIALLY VERIFIED | P2 | Eligibility tested; `booking:new` delivery not verified |
| 8 | Users cannot access another user's bookings | **VERIFIED** | P1 | Owner, other customer (404), assigned worker, admin with and without permission, outside city, super_admin all tested (`bookingDetailAccess` 8/8) |
| 9 | Quote changes require customer approval | **FAILED** | P1 | Quotes are not implemented at all |
| 10 | Job completion updates earnings and settlement | UNVERIFIED | P1 | Earnings and payout code exists; no end-to-end test |
| 11 | Duplicate payment requests handled safely | PARTIALLY VERIFIED | P1 | Guard tested on a stand-in database; real-MongoDB atomicity not verified |
| 12 | Webhook signature and amount verified server-side | PARTIALLY VERIFIED | P1 | Amount and currency now fail closed (`paymentWebhookAmount` 4/4 + reproduction); success path needs a replica set (2 gated); no dedicated signature unit test |
| 13 | Failed, retry, cancel, refund reconcile correctly | **FAILED** | P1 | Refunds are not implemented |
| 14 | Private addresses and GPS excluded from public responses | **VERIFIED** | — | 16 + 4 + 26 executed tests on the serialized responses |
| 15 | Admin city scope, role permissions, session revocation | PARTIALLY VERIFIED | P1 | Scope and permissions verified; revocation now enforced at HTTP, socket, and every session-ending flow (`sessionRevocation` 4/4, `socketRevocation` 2/2, reproduced); Google re-link path untested; account lockout still open |
| 16 | Mobile, tablet, desktop layouts | PARTIALLY VERIFIED | P2 | Homepage and booking form checked at 390px and 1280px in a browser (no overflow, screenshots reviewed); tablet and other pages not checked |
| 17 | Loading, error, empty states | PARTIALLY VERIFIED | P2 | Featured section states implemented; only the ready state observed in a browser |
| 18 | Notifications and duplicate events | **FAILED** | P2 | Known open defect: duplicate notifications on verify and webhook races (Phase 16 F11) |
| 19 | Frontend automated tests and production build pass | **FAILED** | P2 | Build passes (verified). There are **zero** frontend tests. |
| 20 | Admin alerts and audit logs function | **FAILED** | P2 | Alerts are absent. Audit log API exists; no UI. |
| 21 | Backend auth, authorization, ownership, sensitive operations | PARTIALLY VERIFIED | P1 | Route guards, scope, ownership, revocation, and lockout tested; admin booking detail fixed (R-4); remaining: Google re-link path, rate limits on password reset and OTP not reviewed in depth |
| 22 | MongoDB validation, unique constraints, indexes, concurrency | PARTIALLY VERIFIED | P1 | Several unique and partial indexes exist; payment indexes absent; concurrency tested only on a stand-in |
| 23 | Booking, payment, commission, refund, settlement consistency | **FAILED** | P1 | Refunds absent; end-to-end reconciliation not tested |
| 24 | Real-time events and jobs authenticated, authorized, retry-safe | PARTIALLY VERIFIED | P2 | Cross-instance Socket.IO passes; authenticated verifier fails; queue job IDs fixed and enqueue verified |
| 25 | Deployment config, env validation, monitoring, recovery | PARTIALLY VERIFIED | P2 | Env refusal and health endpoints verified; monitoring, backup, rollback have no evidence |

**Totals (Phase 4, review update): 3 VERIFIED · 14 PARTIALLY VERIFIED · 6 FAILED · 2 UNVERIFIED · 0 NOT APPLICABLE (25 items).**
Item 15 is counted as FAILED because one of its three parts (session revocation) fails, even though the
city-scope and permission parts are verified.

## Phase 3 update

Items 8, 12, and 15 changed after the security fixes in `SECURITY_REMEDIATION.md` (R-1, R-3, R-4). Item 12's
success path and item 15's lockout and Google re-link path remain open, as recorded there. Items not listed here
are unchanged from the Phase 2 assessment. Item 21 gained account lockout (R-6).

Item 2 moved from FAILED to PARTIALLY VERIFIED in Phase 4 (see CUSTOMER_UI_AUDIT.md §2).

Phase 5: earnings arithmetic is not verified in this environment (the local stand-in mis-computes multi-accumulator
groups); the summary lacks refunds, pending settlement, and available balance as separate values (`WORKER_UI_AUDIT.md`).

Phase 5 (first pass): the worker view of a pending request no longer exposes the customer's address or phone (R-7). This
supports items 7 and 14; the worker earnings and lifecycle checks remain open (`WORKER_UI_AUDIT.md`).

## Detail

### A. Customer booking

**1. Guest search and location.** Evidence: `App.jsx` routes `/workers/search`, `/services`, `/workers/:workerId`
are outside `ProtectedRoute`. `/workers/search` and `/workers/public` respond 200 without a token (tests:
`workerPrivacy` 7a, search tests). Location: `sections/Hero.jsx:40` reads `data.location` as a city name only.
Missing: PIN-code and locality search, service-area coverage. Fix: add locality and PIN fields to the search
query and to `workerSearch.service.js`; add a test per field. Retest: not run.

**2. Booking state preserved.** Evidence: `Login.jsx:40` and `GoogleAuthSection.jsx:25` restore the route
through `location.state.from`. `BookingCreateForm.jsx` keeps the form in React state. No code persists it
(`grep` for draft persistence finds only auth-token storage). Result: the customer returns to the page with an
empty form. Fix: persist the draft in `sessionStorage`, keyed to the route, with an expiry, and clear it on
successful submission. Do not store any token or personal identifier in it beyond what the form already holds.
Retest: needs frontend tests (none exist).

**3. Categories and eligibility.** Evidence: `booking.controller.js` `eligibleWorkerFilter` and
`findEligibleWorkers`; `categoryResolver.service.js`. Tests: `workerAdminAccess` 8c–8d (approved, available,
category, city filter). Not tested: canonicalisation of an alias such as a plural form. Retest after adding it.

**4. Status transitions and cancellation.** Evidence: conditional `findOneAndUpdate` in each lifecycle handler
(`booking.controller.js`), and `adminBooking.service.js` `writeIfStillInState`. Tests: `bookingStateRaces`
8 / 8 (reassignment, stale complete, admin cancel after completion, admin assign after start). Not tested: the
full matrix of legal and illegal transitions. Required: a table-driven test over every status pair.

**5. Booking details actions.** Evidence: `pages/Bookings/BookingDetails.jsx` exists. Action visibility by status
was not read line by line in this phase and no test exercises it. Status UNVERIFIED until a frontend test covers
each status.

### B. Worker operations

**6. Pending workers cannot accept.** Evidence: `booking.controller.js:533` re-checks
`req.user.workerProfile.verificationStatus === "approved"` on every accept; `protect` reloads the user for each
request. No test sends an accept request from a pending worker and asserts the refusal (`bookingStateRaces`
uses approved workers only). Status UNVERIFIED. Required test: pending and suspended worker, expect 403 and no
state change.

**7. Approved workers receive eligible requests.** Evidence: eligibility filter (see 3). `booking:new` is emitted
to city rooms (`sockets/index.js`). The authenticated Socket.IO verifier that would prove delivery did not pass
(`BASELINE_AUDIT.md` §2 row 8). Status PARTIALLY VERIFIED.

**8. Users cannot access another user's bookings.** Evidence: `booking.controller.js` `getBookingById` returns 404
for a customer who is not the owner, and 404 for a worker who is not assigned. Tests: `workerAdminAccess` 8a,
8b, 8f cover the owner, the assigned worker's view, and admin scope. Not tested: a second customer requesting
the first customer's booking. Required test: that case, expect 404.

**9. Quote approval.** Evidence: no quote model, route, controller, or UI exists. `grep -i quote backend/src`
matches only `utils/csv.js`. Status FAILED: the claim is not supported by the product. Decision needed: build a
quote flow (a new model, endpoints, and a customer-approval state) or remove the claim from the owner checklist.

**10. Completion updates earnings and settlement.** Evidence: `earnings.service.js`, `payout.service.js`,
`commission.service.js`. Unit tests exist for payout only. No test runs completion → payment → earnings →
settlement. Status UNVERIFIED.

### C. Payments and security

**11. Duplicate payment requests.** Evidence: per-booking lease (`payment.controller.js` `acquirePaymentLease`,
`releasePaymentLease`), in-flight recheck inside the lease. Tests: `paymentDuplicateGuard` 5 / 5, including the
stale-read reproduction that failed before the fix. Limit: the stand-in does not enforce a partial unique index
and its conditional updates are not atomic under parallel writers, so the guarantee is verified only by
interleaving. Status PARTIALLY VERIFIED.

**12. Webhook signature and amount.** Evidence: `razorpaySignature.js` (HMAC over the raw body, constant-time
compare); `payment.controller.js` `razorpayWebhook` checks the signature and then applies `payment.captured`
without comparing `entity.amount` to `payment.amount`. The signature path has no dedicated test. Status FAILED
(amount). Fix: compare the captured amount with the stored amount, fail closed, and record a review item. Add a
signature unit test with a fixed raw body.

**13. Failed, retry, cancel, refund.** Evidence: failed webhook and verify paths set `paymentStatus: failed`
(`payment.controller.js`). Refund: `constants/auditActions.js:92-99` states "NOT YET WIRED — no refund endpoint
exists yet". Status FAILED. Decision needed on refund scope and the reconciliation rules before implementation.

**14. Private addresses and GPS excluded.** Evidence: `services/workerSearch.service.js` `PUBLIC_PROJECTION`;
`worker.controller.js` `listPublicWorkers` and the customer branch of `getWorkerById`; `booking.controller.js`
`bookingWorkerSelect`; `findEligibleWorkers` public select. Tests executed and passing: `workerPrivacy` 16 / 16,
`workerPublicCache` 4 / 4, `workerAdminAccess` 26 / 26. Staff views intentionally include the address, under
the policy in Phase 19. Status VERIFIED for the tested endpoints. Remaining: an endpoint not covered by these
suites would need its own test.

**15. City scope, permissions, session revocation.** Evidence: `utils/scope.js` `applyCityScope`, `canManageCity`;
`middleware/auth.js` `authorize`, `requirePermission`; `User.hasPermission`. Tests passing: `adminCityScope`
10 / 10; `workerAdminAccess` 2a–2d, 3a–3b, 5c–5d. Failed part: `protect` does not check token age against a
password or revocation timestamp, so an access token survives reset and logout-all (`BASELINE_AUDIT.md` B-2).
Status FAILED.

### D. UI and operations

**16. Layouts.** No browser in this environment. No responsive test. UNVERIFIED.

**17. States.** Not exercised. UNVERIFIED.

**18. Notifications and duplicate events.** Known open defect: a verify call and a webhook for the same payment
can both emit a payment notification (Phase 16 F11, `payment.controller.js`). Queue job IDs are now unique and
enqueue-verified against real Redis (Phase 16), which removes duplicate queue jobs for one event but not the
duplicate emission. Status FAILED (P2).

**19. Frontend tests and build.** Build: `npm run build` passes (verified in this phase). Tests: none exist, and
no test runner is installed. The claim "frontend automated tests pass" cannot be made. Status FAILED for the
test part.

**20. Alerts and audit logs.** Alerts: no backend route, service, model, or UI (`grep -i alert backend/src`
returns nothing). Audit logs: `routes/adminAuditLog.routes.js` exposes `/admin/audit-logs` behind
`view_audit_logs`; there is no frontend page. Status FAILED for alerts; audit log is API-only.

### E. Additional verification

**21. Backend auth, authorization, ownership, sensitive operations.** Verified: route guards for worker and admin
routes (`workerAdminAccess`), city scope (`adminCityScope`), ownership of booking detail (partial, item 8).
Open: access-token revocation (15), lockout (B-3), admin booking detail without `manage_bookings` (B-4). Status
PARTIALLY VERIFIED.

**22. MongoDB validation, indexes, concurrency.** Present in code: unique `User.email`; unique `Review.booking`;
partial unique `CommissionSettlement` index; `Payment` has no unique index on `gatewayOrderId` or `transactionId`.
Concurrency tests run on a stand-in only. Status PARTIALLY VERIFIED.

**23. Consistency under retries and failures.** Duplicate-create guard verified (11). Commission idempotence and
settlement uniqueness exist in code. Refund absent (13). No end-to-end reconciliation test. Status FAILED.

**24. Real-time and background jobs.** Verified: the cross-instance Socket.IO check passed on two instances with
a Redis adapter; queue job IDs enqueue against real Redis (`notification-…`). Not verified: the authenticated
multi-instance verifier; BullMQ retry and dead-letter behaviour. Status PARTIALLY VERIFIED.

**25. Deployment, env validation, monitoring, recovery.** Verified: production refusal without `JWT_SECRET`
(exit 1); development boot with `/health` and `/api/v1/health/ready` (database connected). Not verified: monitoring
and alerting, backups, restore, rollback, staging parity. `render.yaml` and `.env.example`-less configuration
cannot be checked against each other (B-14). Status PARTIALLY VERIFIED.

## Items to decide before the next phase

1. **Quotes (9):** build or remove.
2. **Refunds (13, 23):** scope and reconciliation rules.
3. **Booking draft (2):** confirm the persistence policy.
4. **Frontend tests (19):** choose a runner. Adding one is a dependency decision.
