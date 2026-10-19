# KaamSetu — Worker UI Audit (Phase 5, first pass)

This pass covers the worker's view of incoming requests. It is not the full worker phase: earnings, payouts, the job
lifecycle with quotes, and profile and verification editing were not browser-checked in this pass.

## Checked and found

| Area | Check | Result |
|---|---|---|
| Assigned requests (`GET /bookings/assigned`) | Pending request exposes the customer's full address and phone to the worker | **Defect.** Fixed (SECURITY_REMEDIATION R-7). |
| Worker booking detail (`GET /bookings/:id`, worker branch) | Same exposure for a pending request | **Defect.** Fixed (R-7). |
| Job card (`WorkerJobsPanel.jsx`) | Shows an empty address before acceptance | Changed to an explicit note (R-7). Browser-checked. |
| Accepted job | Address and contact are needed | Shown (verified by test). |
| Worker authorization on other workers' bookings | Covered by existing booking tests | Not re-tested in this pass. |

## Verified in this pass

- Backend: `workerRequestPrivacy` 5 / 5; full unit suite 416 / 416; integration 124 pass, 0 fail, 3 deliberate skips.
- Frontend: build passes; lint 0 errors, 18 warnings (unchanged count).
- Browser (`e2e/ui-worker-jobs.mjs`): worker sees the pending request with the note, no address, no phone.

## Earnings arithmetic (second pass)

- **Source:** `services/earnings.service.js` `getWorkerEarnings` sums `paid` Payment records (`amount`, `commissionAmount`,
  `workerAmount`) for the worker in one `$group`. Refunded, pending, and failed payments are excluded by the match.
- **Returned:** `totalGross`, `totalCommission`, `totalEarnings`, `paidJobs`. That is all.
- **Not returned (brief requirement):** refunds or adjustments as a separate value, pending settlement (cash commission
  due but not settled), and a separate available balance. `services/payout.service.js` computes a balance and payouts, but
  the worker summary does not show them separately. This is a gap against the brief.
- **Test:** `__integration_tests__/earningsArithmetic.integration.test.js`. The zero-earnings case passes (1 / 1 run here).
  The three total-checking tests need real MongoDB: they are gated behind `MONGO_AGGREGATION_TESTS=1`.
- **Local stand-in limit (verified with a minimal probe):** the stand-in returns 0 for every `$sum` accumulator after the first
  in one `$group`. Two accumulators gave `[833, 0]`. Each accumulator on its own was correct. Real MongoDB supports the
  combined `$group`. The application query was not changed for the stand-in.
- **Status:** earnings arithmetic is **not verified** in this environment (matrix item 10 stays UNVERIFIED).

## Not done in this pass (remaining Phase 5)

- Earnings UI: values come from the server (`WorkerEarningsSummary.jsx`, `WorkerBalanceCard.jsx`). The separated values in the
  brief are not yet returned (see the earnings section above).
- Job lifecycle with quotes: quotes do not exist (matrix item 9). Accept, start, and complete are server-enforced
  (booking tests); the UI path was not browser-checked.
- Availability toggle, working hours, service areas, skill selection, document submission, verification status display,
  reviews received, and notifications for the worker.
- Mobile and tablet layout of the worker dashboard.
- Frontend tests: none exist (matrix item 19).
