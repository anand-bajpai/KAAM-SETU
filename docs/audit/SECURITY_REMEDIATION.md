# KaamSetu — Security Remediation (Phase 3)

Each entry gives the finding, the change, the regression tests, and proof that each test fails without its fix.
"Reproduction" means the test was run with the fix temporarily removed from a copy of the file, then restored.

## Fixed in this phase

### R-1 Access tokens survived password change, password reset, logout-all (BASELINE B-2; matrix item 15)
- **Cause:** `protect()` checked only that the user existed and was active. Nothing tied a token to a session
  cutoff, so a stolen token stayed valid for its full lifetime.
- **Change:** `User.tokensValidAfter` is set by reset, change-password, logout-all, and the Google re-link branch
  (`controllers/auth.controller.js`). Every new access token carries `iatMs` (milliseconds, `generateToken`).
  `isAccessTokenRevoked()` (`utils/tokens.js`) refuses a token issued before the cutoff. It is enforced in
  `middleware/auth.js` `protect()` and in the Socket.IO handshake (`sockets/index.js` `authenticateSocket`).
  Legacy tokens without `iatMs` fall back to whole-second `iat`; a token with neither claim is refused once a cutoff exists.
- **Tests:** `utils/__tests__/tokenRevocation.unit.test.js` (7/7); `__integration_tests__/sessionRevocation.integration.test.js`
  (4/4, over HTTP: change-password then refresh, logout-all with another user unaffected, reset-password);
  `__integration_tests__/socketRevocation.integration.test.js` (2/2, real Socket.IO handshake).
- **Reproduction:** with the `protect()` check disabled, 3 of 4 HTTP tests fail (`not ok` on the old-token 401). With the
  socket check disabled, the handshake test fails. Both were restored afterwards.
- **Not directly tested:** the Google re-link branch sets the cutoff (one line). It needs Google credentials to exercise.
- **Frontend behaviour:** the API client refreshes on 401 and retries once (`frontend/src/services/api.js`). A revoked
  token therefore triggers a silent refresh. This is read from the code, not tested by a browser.

### R-2 Email recipient could be more than one mailbox (Phase 16 P3 follow-up; new finding)
- **Cause:** the User schema regex `^[^\s@]+@[^\s@]+\.[^\s@]+$` allows commas, so `victim@x.com,attacker@y.org`
  passed validation and `sendMail` delivered to both. Verification OTPs and reset links could reach a third party.
- **Change:** `utils/emailAddress.js` (`isStrictEmailAddress`, `assertSingleRecipient`). Applied in `register`,
  `registerWorker`, and `createStaff` (400 "Please provide a valid email address", no account created), and as a guard at
  the top of `sendEmail` (`services/email.service.js`), so no send bypasses it.
- **Tests:** `utils/__tests__/emailAddress.unit.test.js` (25/25, including 21 malformed cases and `sendEmail` refusal);
  `__integration_tests__/authEmailValidation.integration.test.js` (4/4, HTTP, three refusal cases and one valid registration).
- **Reproduction:** without the three controller guards, the three refusal tests fail (accounts are created).

### R-3 Webhook marked a payment paid without checking the captured amount (Phase 16 F10; matrix item 12)
- **Cause:** `razorpayWebhook` (`controllers/payment.controller.js`) applied `payment.captured` after the signature check
  without comparing `entity.amount` or `entity.currency` with the stored payment.
- **Change:** on mismatch (including a missing amount) the payment is set to `failed` with
  `statusReason: "gateway_amount_mismatch"` and `transactionId` recorded, the booking is untouched, an audit entry is
  written (`PAYMENT_FAILED`), a `logger.error` is emitted, and the handler returns 200 so Razorpay does not retry. The
  captured funds need manual reconciliation, because no automated refund flow exists.
- **Tests:** `__integration_tests__/paymentWebhookAmount.integration.test.js`: 4 pass (mismatch, currency, missing amount,
  bad signature), 2 skipped (success path, transaction-dependent; `MONGO_TRANSACTION_TESTS=1` on a replica set).
- **Reproduction:** with the check disabled, 3 mismatch tests fail (the payment is marked paid).
- **Unit test update:** `controllers/__tests__/paymentAuditLog.unit.test.js` expected two `PAYMENT_FAILED` call sites; it now
  expects three, with the new one named in the message.

### R-4 Admin booking detail did not require `manage_bookings` (Phase 19 R1; matrix item 8)
- **Cause:** `getBookingById` checked city scope only for admins. The list endpoint required the permission.
- **Change:** `controllers/booking.controller.js` `getBookingById` returns 403 `Missing required permission: 'manage_bookings'`
  before the city check.
- **Tests:** `__integration_tests__/bookingDetailAccess.integration.test.js` (8/8): owner 200, other customer 404 (no existence
  leak), assigned worker 200, admin with permission 200, admin without it 403, admin outside city 403, super_admin 200, anonymous 401.
  `controllers/__tests__/booking.controller.unit.test.js` gained a permission-denied case and its outside-city fixture now uses
  the `fakeAdmin` helper (which mirrors the real `hasPermission()`).
- **Reproduction:** with the check disabled, the admin-without-permission test fails.

### R-6 No account lockout after repeated failed sign-ins (BASELINE B-3)
- **Cause:** the sign-in limiter is per IP only, so guessing one account from many addresses was not limited.
- **Change:** `User.failedLoginCount` and `User.lockedUntil`. Five consecutive wrong passwords lock the account for 15 minutes
  (`utils/loginLockout.js`). While locked, the password is not checked and the response is 423 with the minutes remaining.
  A successful sign-in clears the counter and the lock. The counter is incremented and the lock applied by conditional
  single-document updates (`recordFailedLogin` in `controllers/auth.controller.js`).
- **Design choices:** the lock is checked before the password, so a locked account reveals nothing. An unknown address
  still gets the ordinary 401 and creates no state. The lock is per account, so it does not affect other accounts.
- **Tests:** `utils/__tests__/loginLockout.unit.test.js` (6/6, boundaries and minute rounding);
  `__integration_tests__/loginLockout.integration.test.js` (6/6, over HTTP: five failures then 423, isolation,
  expiry, reset-on-success, unknown address). The HTTP file gives each test its own source address (trust proxy plus
  X-Forwarded-For) so the per-IP limiter does not couple the tests; the production server is unchanged.
- **Reproduction:** with the lock check disabled, the lock tests fail (3 of 6).
- **Unit test update:** the phone-login wrong-password test in `controllers/__tests__/auth.controller.unit.test.js` now stubs
  the new failure-counter write, because the fake user is not persisted. Its assertion (401) is unchanged.
- **Frontend:** the sign-in error display shows `err.response.data.message`, so the 423 message reaches the user.

### R-7 Workers saw the customer's full address and phone before accepting (Phase 5)
- **Cause:** `listAssignedBookings` and the worker branch of `getBookingById` returned the whole booking, with the customer's
  `address` and populated `user.phone`, for requests still `pending`. A worker who might reject the job received the
  customer's home address and phone.
- **Change:** `bookingForWorker()` in `controllers/booking.controller.js`. For `accepted`, `in_progress`, and `completed` it
  returns the address and contact as before. For any other status it removes `address`, keeps only the customer's name, and
  sets `addressVisible: false`. Customer and admin responses are unchanged.
- **Tests:** `__integration_tests__/workerRequestPrivacy.integration.test.js`, 5 / 5 pass: pending hides address and phone; cancelled
  hides address; accepted shows the address the worker needs; worker booking detail hides a pending address; the customer still
  sees their own address.
- **Reproduction:** with the worker view disabled, 4 of 5 tests fail.
- **UI:** the job card in `components/dashboard/WorkerJobsPanel.jsx` shows "full address shared when you accept" instead of a
  blank address. Browser-checked: the note appears; neither the address nor the phone is on the page.

### R-5 Dependency advisories (BASELINE B-1)
- Applied `npm audit fix` without `--force` in both projects. Nine transitive backend packages changed, none across a major
  version. Direct updates: `express` 4.22.2 → 4.22.3, `morgan` 1.11.0 → 1.12.1, `multer` 2.2.0 → 2.4.0. Frontend `axios`
  → 1.20.0.
- Frontend production audit: **0** vulnerabilities (was 1 high).
- Backend production audit: **3** remaining (was 11, including 1 critical in `proxy-addr`, now resolved).

## Open (not fixed in this phase)

| ID | Item | Why it is open | Next step |
|---|---|---|---|
| O-1 | `nodemailer` 6.10.1 → 10.x (high, advisory: SMTP command handling and address parsing) | v10 requires Node ≥ 20; `backend/package.json` declares `engines.node >= 18.18`. Upgrading changes the supported runtime. | Decide the runtime; then upgrade and run the email suites. R-2 already blocks the recipient-splitting case; the code never passes `envelope` or `size` options. |
| O-2 | `gaxios` and `uuid` (moderate, transitive) | `npm audit fix` left them; the fixes need a targeted update. | Check the dependency chain and update the parent package. |
| O-3 | `render.yaml` sets `JWT_EXPIRES_IN=7d` | Deployment setting. Changing it needs authorization. Revocation (R-1) limits the exposure of a stolen token, but the window is still 7 days. | Owner decides; the code default is 15 minutes. |
| O-5 | Razorpay refund flow absent (BASELINE B-6) | Product decision: scope and reconciliation rules. | Decision needed before implementation. |
| O-6 | Credential rotation (Phase 17 P0-2, P0-3) | Owner action; not performed by any tool or code change. | `docs/security/CREDENTIAL_EXPOSURE_CHECKLIST.md`. |
| O-7 | Transaction success path of the webhook | Needs a real replica set; the local stand-in rejects transaction fields. | Run `MONGO_TRANSACTION_TESTS=1` against a replica set. |
| O-8 | Google re-link revocation line | Needs Google credentials to exercise. | Staging test with a test Google account. |
| O-9 | Real-MongoDB concurrency | The local stand-in is not atomic under parallel writers. | Run the burst test (`MONGO_CONCURRENCY_TESTS=1`) against a replica set. |
