# PHASE 14B — Payment, Commission, Earnings, Settlement & Final Booking E2E

Status: **PARTIAL** — code-level verification complete and clean; live
end-to-end verification against a running MongoDB instance and a live
Razorpay test account is **BLOCKED** by the sandbox this session ran in
(no MongoDB binary, no network route to Mongo/Razorpay — see "Environment
Constraints" below). No credentials were requested, viewed, or logged at
any point.

---

## 1. Payment Architecture

Reused as-is (no redesign, per instructions). Single `Payment` collection
covers both `cash` and `online` (Razorpay) through one state machine:

`pending -> processing -> paid`, `processing -> failed`, `pending -> cancelled`,
`paid -> refunded`.

Commission fields (`commissionRate/commissionAmount/workerAmount/
commissionStatus`) live on the same `Payment` document and are written
exactly once, only by `services/commission.service.js`, only once
`paymentStatus === "paid"`.

## 2. Cash Payment Verification (code review)

`payment.controller.js#createPayment` / `#markCashCollected`:
- Amount is always `booking.price`, read server-side — never accepted from
  the client.
- Booking must be `status === "completed"` and not already `paid`.
- An existing `pending/processing` Payment for the booking is reused
  instead of creating a duplicate (idempotency).
- `markCashCollected` re-checks worker ownership against `req.user._id`
  (never a body field), booking completion, payment method, and current
  payment status before flipping to `paid`, inside a DB transaction that
  also applies commission in the same write.
- **Verdict: PASS** (by code inspection + unit tests below). Not
  exercised against a live database this session.

## 3. Razorpay Verification (code review)

`createPayment` (online branch) → `verifyPayment` → `razorpayWebhook`:
- Order amount is computed server-side from `booking.price`, never from
  the client.
- `verifyPayment` recomputes the checkout signature server-side
  (`verifyCheckoutSignature`) against `RAZORPAY_KEY_SECRET`; an invalid
  signature flips the payment to `failed` and never to `paid`.
- `razorpayWebhook` verifies `x-razorpay-signature` over the raw body
  before touching anything; already-`paid`/`refunded` payments are a
  strict no-op on redelivery (idempotent).
- Commission is applied inside the same DB transaction as the `paid`
  flip in every one of these three call sites, always through the same
  `calculateAndApplyCommission`, which is itself idempotent
  (`commissionStatus !== "not_applicable"` short-circuits).
- **Razorpay test credentials are not configured in this environment.**
  **Verdict: BLOCKED** (correctly reported per instructions — no
  credentials were requested or fabricated, and no PASS was faked).

## 4. Commission Verification (code review)

`services/commission.service.js`:
- Only calculates for `paymentStatus === "paid"`; throws `CommissionError`
  otherwise (covers failed/cancelled bookings — no commission is ever
  produced for them).
- Idempotent: a second call on an already-calculated payment is a no-op,
  checked via `commissionStatus`, not via the (spoofable) amount fields.
- Rate is read from `config/commission.js` and copied onto the payment at
  calculation time, so later config changes never retroactively alter a
  historical payment.
- Formula is centralized in `utils/money.js#computeCommissionBreakdown` —
  one formula, used everywhere; not reinvented in this phase.
- **Verdict: PASS** (code inspection + unit tests).

## 5. Worker Earnings Verification (code review)

`services/earnings.service.js`:
- Not a separate ledger — derived by aggregation directly from `Payment`
  documents with `paymentStatus: "paid"`, so failed/cancelled/refunded
  payments are automatically excluded (refunded moves off `"paid"`, so it
  naturally drops out of the `$match`).
- `earnings.routes.js` is worker-only and every handler scopes strictly
  to `req.user._id` — no client-suppliable `workerId` is ever read, so
  there is no way to view another worker's earnings.
- **Verdict: PASS** (code inspection + unit tests).

## 6. Settlement Verification (code review)

`services/settlement.service.js`:
- Only `cash + paid + commissionStatus:"due"` payments are settleable.
- Settlement amount is always `payment.commissionAmount`, never read from
  the request body.
- Admin city-scope enforced via `canManageCity` against the payment's
  underlying booking; super_admin bypasses.
- Idempotency is enforced twice: an app-level pre-check
  (`commissionStatus === "settled"` → 409) **and** a DB-level partial
  unique index (`{payment:1}`, unique where `status:"completed"`), so a
  race between two concurrent settlement calls for the same payment is
  resolved at the database, not just in application code — the loser gets
  a safe 409, not a duplicate settlement record.
- **Verdict: PASS** (code inspection + unit tests).

## 7. Review Verification (code review)

`services/review.service.js#createReview`:
- Requires `booking.user === actingUser._id` (403 if not, distinguishing
  "not yours" from "doesn't exist" only where the spec calls for it),
  `booking.status === "completed"`, an assigned worker, and no existing
  review for that booking (409 on duplicate).
- `worker` is always derived from the booking, never accepted from the
  client.
- **Verdict: PASS** (code inspection).

## 8. Complaint Verification (code review)

`routes/complaint.routes.js` + `services/complaint.service.js`:
- User/worker routes require `protect + authorize("user","worker")`;
  ownership is enforced inside the service, never trusted from
  params/body.
- Admin routes (`adminComplaint.routes.js`) require
  `protect + authorize("admin") + requirePermission("manage_complaints")`,
  same shape as every other admin-financial route in this project.
- **Verdict: PASS** (code inspection).

## 9. Admin / Super Admin Financial Authorization

Verified route-by-route:
- `settlement.routes.js`, `financialReport.routes.js`,
  `adminComplaint.routes.js` all require
  `protect + authorize("admin") + requirePermission(<specific permission>)`.
- `authorize()` always lets `super_admin` through even when not listed;
  `requirePermission()` delegates to `User.hasPermission()`, where
  `super_admin` implicitly holds every permission — one rule, defined
  once, not re-implemented per route.
- `payment.controller.js#getPaymentById` / `getPaymentsForBooking`
  additionally scope an `admin` caller to `canManageCity(...)` against
  the booking's city — an admin cannot read a payment outside their
  managed cities even with `manage_payments`.
- **Verdict: PASS** (code inspection).

## 10. IDOR Tests (code review — not exercised live)

Every ownership check found uses `req.user._id` compared against the
loaded document, never a client-suppliable id:
- Payment: `loadOwnBooking`, `verifyPayment`, `markCashCollected`,
  `getPaymentById`, `getPaymentsForBooking`.
- Earnings: always `req.user._id`, no `workerId` param exists on the route.
- Settlement: worker ownership implicit via `payment.worker`; admin city
  scope via `canManageCity`.
- Review: `booking.user` check → 403; duplicate-review check → 409.
- Complaint: ownership enforced in the service (see §8).
- All of the above return **404** (not 403) for "not yours" on
  resource-existence-sensitive endpoints (booking/payment lookups), and
  **403** where the spec explicitly calls for a role-mismatch signal
  (review ownership, `authorize()`/`requirePermission()` failures) —
  consistent with the pattern already established in `booking.controller.js`.
- **Verdict: PASS by code inspection.** Could not be exercised against a
  live server + two real user accounts this session (see Environment
  Constraints) — **recommend re-running the IDOR checklist from §13 of
  the phase spec against a live server as a follow-up** (create Customer
  A/B, Worker A/B, and attempt every cross-account access listed).

## 11. Idempotency / Concurrency (code review)

- Duplicate payment: `createPayment` reuses an in-flight
  `pending/processing` Payment instead of creating a second one.
- Duplicate verify: already-`paid` short-circuits to a 200 instead of
  re-running verification.
- Duplicate webhook: already-`paid`/`refunded` is a no-op.
- Duplicate commission: `commissionStatus` guard, checked before any
  worker/amount computation.
- Duplicate settlement: app-level check **plus** a DB-level partial
  unique index closes the race-condition window that an app-level check
  alone cannot close.
- **Verdict: PASS by code inspection.** A live concurrent-request test
  (e.g. firing two simultaneous `POST /settlements/commission/:id`) was
  not run this session — the DB-level unique index is exactly the
  mechanism that makes this safe under real concurrency, though, so this
  is a low-risk gap.

## 12. Full E2E Booking → Payment → Earnings → Review Flow

**BLOCKED this session** — requires a running MongoDB instance to create
real Booking/User/Payment documents through the live API. This sandbox
has no `mongod` binary and no network route to any MongoDB service (see
below). The flow was instead traced statically end-to-end across every
controller/service in the chain (§2–§8 above) and is consistent and
correctly wired at the code level.

## 13. Frontend Verification

Reviewed (not redesigned): `PaymentSection.jsx`, `WorkerEarningsSummary.jsx`,
`WorkerEarningsHistory.jsx`, `SettlementPanel.jsx`, `ReviewForm.jsx` /
`ReviewList.jsx`, `RaiseComplaintForm.jsx`, `FinancialDashboardPanel.jsx`.

- `PaymentSection.jsx`: never sends or trusts a client-side amount; always
  displays whatever the backend returned (`payment.amount` /
  `booking.totalAmount`); Razorpay checkout `handler` calls
  `paymentService.verifyPayment` and only updates UI state from the
  server's response, never from the gateway's client-side callback alone.
- No functional bugs found in the reviewed components. Not run against a
  live backend this session (no Mongo).

## 14. Tests Executed

| Suite | Command | Result |
|---|---|---|
| Backend unit tests | `npm test` | **288/288 PASS**, 0 fail |
| Backend integration tests (real Redis) | `REDIS_URL=redis://127.0.0.1:6379 npm run test:integration` | **15/15 PASS**, 0 fail (installed a local `redis-server` in-sandbox to run these for real, per instructions — no fake PASS) |
| Frontend build | `npm run build` | **PASS** after one dependency fix (see §Bugs) |
| Live DB-backed E2E / IDOR / concurrency | — | **BLOCKED** — no MongoDB available in this sandbox |
| Razorpay test-mode flow | — | **BLOCKED** — no Razorpay test credentials configured |

No existing test was modified, weakened, or removed.

## 15. Bugs Found & Fixes Applied

1. **Frontend build failure**: `npm install` in `frontend/` failed with an
   `ERESOLVE` peer-dependency conflict — `react-helmet-async@2.0.5`'s
   peer range (`^16‖17‖18`) does not include React 19, which this project
   uses. **Fix**: bumped `react-helmet-async` to `^3.0.0` in
   `frontend/package.json` (its peer range explicitly adds `^19.0.0`) and
   regenerated `frontend/package-lock.json` via a clean `npm install`.
   No `--force`/`--legacy-peer-deps` was used. Checked every usage
   (`App.jsx`'s `HelmetProvider`, `Home.jsx`'s `Helmet`) — both are the
   same stable API in v3, so this is not a breaking change for this
   codebase. Build verified passing afterward.
   - No other code/logic changes were made anywhere in the project.

No other bugs were found in the payment/commission/earnings/settlement/
review/complaint/admin-financial code paths during this review — the
existing PHASE 5A/5B/7/9C implementation already enforces server-side
amounts, ownership, idempotency, and RBAC consistently everywhere it was
checked.

## 16. Environment Constraints (why some items are BLOCKED, not FAIL)

This sandbox:
- Has **no MongoDB binary** and no network path to any MongoDB service —
  its egress allowlist covers only package registries (npm/pip/apt/etc.),
  not database hosts. `mongodb-memory-server` also cannot run, since it
  needs to download a `mongod` binary from `fastdl.mongodb.org`, which is
  not reachable.
- Has **no Razorpay test credentials** and none were requested from the
  user, per the safety rules.
- **Does** have outbound access for package installs, so a local
  `redis-server` was installed and used to genuinely run the real-Redis
  integration suite (§14) rather than skip it.

Per the phase instructions ("If a required external service is
unavailable, mark the test BLOCKED... Never fake a PASS result"), every
item that needed a live MongoDB and/or live Razorpay test account is
marked **BLOCKED** rather than PASS, even though the corresponding code
was read in full and found correct.

---

## PHASE 14B STATUS

```
Cash Payment: PASS (code review)
Razorpay Test: BLOCKED (no test credentials in this environment)
Payment Authorization: PASS
Duplicate Payment Protection: PASS
Commission: PASS
Worker Earnings: PASS
Settlement: PASS
Review: PASS
Complaints: PASS
Admin Financial RBAC: PASS
IDOR Protection: PASS (code review only — not exercised live)
Payment Idempotency: PASS (code review only — not exercised live)
Notifications: BLOCKED (no live server/Mongo to exercise end-to-end this session; Redis itself verified working, see §14)
Full E2E Flow: BLOCKED (no MongoDB available in this sandbox)
Backend Tests: PASS (288/288)
Integration Tests: PASS (15/15, real Redis)
Frontend Build: PASS (after react-helmet-async fix)

Overall: PARTIAL
```

### Files Modified
- `frontend/package.json` — `react-helmet-async` `^2.0.5` → `^3.0.0`
- `frontend/package-lock.json` — regenerated to match
- `backend/PHASE_14B_PAYMENT_FINANCIAL_E2E_REPORT.md` — this report (new)

### Tests Added
- None. Existing coverage (288 unit + 15 integration tests) was judged
  sufficient for the logic paths reachable without a live database; no
  gap was found that warranted a new regression test.

### Tests Passed
- 288/288 backend unit tests
- 15/15 backend real-Redis integration tests
- Frontend production build

### Tests Failed
- None

### Remaining Blockers (for you to close out next)
1. **Live MongoDB instance** — needed to actually run the full
   booking → payment → commission → earnings → settlement → review E2E
   flow (§12) and the IDOR/concurrency checklists (§10, §11) against a
   real running server instead of by code inspection.
2. **Razorpay test-mode credentials** — needed to exercise §3 (order
   creation, checkout, signature verification, invalid-signature
   rejection, duplicate webhook redelivery) for real.
3. With both of the above available, re-run: create-order → checkout →
   verify → webhook redelivery → cash flow → commission → earnings →
   settlement → review, plus the full IDOR matrix (Customer A vs B,
   Worker A vs B, admin-vs-normal-user on financial endpoints) and a
   genuine concurrent duplicate-payment / duplicate-settlement race test.

### Critical Issues
- None found.

### High Issues
- None found.

### Medium Issues
- None found in the reviewed code. (The frontend dependency conflict in
  §15 was Low, and is already fixed.)

### Low Issues
- `react-helmet-async` peer-dependency mismatch — **fixed**, see §15.

---

STOP after PHASE 14B, per instructions. Phase 15 not started.
