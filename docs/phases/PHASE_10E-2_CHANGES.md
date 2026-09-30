# PHASE 10E-2 — Database + External Services Production Readiness

Full review of MongoDB, indexes, Cloudinary, email, Razorpay, cash
payments, Socket.IO, webhooks, and security. Most areas were already
production-solid from earlier phases (10A–10D). One real gap was
found and fixed; everything else is a verified-clean report below.

## Code changes

1. **`src/constants/auditActions.js`** — added `PAYMENT_CREATED` and
   `CASH_PAYMENT_CONFIRMED` (both now wired below), and
   `PAYMENT_REFUNDED` (defined for schema/filter completeness, marked
   NOT YET WIRED — no refund endpoint exists in this codebase).

2. **`src/controllers/payment.controller.js`** — payment events were
   never written to `AuditLog`, despite `PAYMENT_VERIFIED`/
   `PAYMENT_FAILED` already being defined for exactly this purpose.
   Wired `logAuditAction(...)` (the existing audit wrapper — no new
   logging architecture) into all 6 payment-state-changing branches:
   - `createPayment` (cash) → `PAYMENT_CREATED`
   - `createPayment` (online) → `PAYMENT_CREATED`
   - `verifyPayment` success → `PAYMENT_VERIFIED`
   - `verifyPayment` signature failure → `PAYMENT_FAILED`
   - `razorpayWebhook` `payment.captured` → `PAYMENT_VERIFIED`
   - `razorpayWebhook` `payment.failed` → `PAYMENT_FAILED`
   - `markCashCollected` → `CASH_PAYMENT_CONFIRMED`

   The webhook route has no `req.user` (Razorpay calls it directly),
   so those two calls resolve to `actor: null, actorRole: "system"`
   automatically via the existing `logAuditAction` wrapper — no
   special-casing needed.

3. **`src/controllers/__tests__/paymentAuditLog.unit.test.js`** (new)
   — static regression test, same technique as the existing
   `paymentLogging.unit.test.js`: confirms each audit action fires at
   the expected call sites, and that no `logAuditAction(...)` call
   site ever closes over `req.body`, a Razorpay secret, or a
   signature.

`npm test`: **169/169 passing** (163 pre-existing + 6 new).

## Verified clean, no change needed

- **MongoDB** — URI env-only, never logged (even in scrubbed error
  paths); lifecycle logging in place; graceful shutdown closes
  Socket.IO → HTTP → Mongo in order.
- **Indexes** — reviewed against User/Worker/Booking/Payment/
  Commission/Settlement/Complaint/Notification/AuditLog/Service/
  Category; no duplicates, no unnecessary indexes, no missing
  high-value indexes found.
- **User email uniqueness** — lowercase/trim/unique/index consistent;
  duplicate registration returns 409 with no Mongo internals leaked
  (`errorHandler.js` already generic-izes E11000 across every model).
- **Cloudinary** — configured, backend-only secret, but not yet wired
  to any route (no upload middleware exists yet) — validation/
  cleanup/failure-handling items are N/A until that feature is built.
- **Email** — SMTP env-only; dev simulates / prod throws on missing
  config; never logs recipient, OTP, or reset link. No retry queue
  (intentionally not added — documented as future work per the phase
  spec's explicit instruction not to introduce Redis/BullMQ here).
- **Razorpay** — amount always server-derived from `booking.price`;
  signature verification is timing-safe and server-side; webhook
  verifies raw-body HMAC; create/verify/webhook are all idempotent;
  secrets never reach the frontend.
- **Payment state machine** — transitions are guarded at every branch
  (e.g. `paid`/`refunded` short-circuit the webhook as a no-op).
- **Commission/settlement** — single shared
  `calculateAndApplyCommission()` call site across
  verify/webhook/cash-collect; idempotent via `commissionStatus`.
- **Socket.IO** — JWT-authenticated, CORS locked to configured
  origins, token never logged, single-instance (no Redis adapter —
  documented as a scaling consideration, not added).
- **External error handling** — Razorpay/Cloudinary/email failures
  already convert to safe `{ success: false, message }` responses,
  never leaking provider internals.
- **Security scan** — no hardcoded secrets/keys/credentials found
  anywhere in `src/`.

## Documented only (no code/infra change, per phase scope)

- **Production DB** — dedicated Atlas database, least-privilege user,
  network access list, backup strategy: documentation only, no real
  database touched.
- **Backups** — recommend Atlas continuous backups + periodic restore
  drills; not automated in application code.
- **Data retention** — Payment/Settlement/AuditLog/Complaint should
  be retained long-term for compliance; no automatic deletion exists
  or was added.
- **Mongo connection timeouts** — Mongoose 8's defaults
  (`serverSelectionTimeoutMS` 30s) are reasonable as-is; no override
  added, to avoid unnecessary connection options.

## Not done (belongs to Phase 10E-3, per instructions)

No deployment, no Render/Railway/Vercel/AWS configuration, no DNS
changes, no live credential switch.
