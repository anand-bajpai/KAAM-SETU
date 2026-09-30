# PHASE 13B-2B — Cleanup Queue, Monitoring, Health/Readiness — FINAL REPORT

## Scope note (read first)

This phase adds the last piece of the BullMQ background-job system: a maintenance-only
**cleanup queue + worker**, safe **queue monitoring**, **health/readiness** integration,
and confirms **worker lifecycle** + **graceful shutdown** for all three queues
(email, notification, cleanup).

**Nothing already-working was rewritten.** `src/queues/email.queue.js`,
`src/queues/notification.queue.js`, `src/workers/email.worker.js`,
`src/workers/notification.worker.js`, and `src/services/queueService.js` are untouched.
`src/controllers/healthController.js` and `src/controllers/dashboard.controller.js` got
small, additive changes only (documented below) — no existing route, response shape, or
test was altered in a breaking way.

**Environment constraint, stated plainly:** this sandbox has no MongoDB server available
(same constraint noted in `PHASE_13A5_REAL_REDIS_VERIFICATION.md`). Redis, however, *is*
available — `redis-server` installs cleanly from Ubuntu's own apt repo. So:

- **Cleanup queue/worker/scheduler mechanics** (real BullMQ `Queue`/`Worker`/
  `upsertJobScheduler`, real job completion/failure states, real `Queue#clean()`) were
  verified against an **actual live Redis 7.0.15 instance** — genuine, not simulated. See
  "Real-Redis verification" below for the exact commands and output.
- **`cleanup:expired-records`'s MongoDB interaction** (the `User.updateMany()` calls) was
  verified via unit tests that mock `User.updateMany` (same technique
  `email.worker.js`'s own test suite already uses for `User.findById`) — not against a
  live MongoDB, for the same reason Phase 13A.5 couldn't either.
- The default `npm test` suite (no `REDIS_URL`) remains the authoritative,
  CI-representative test run — it needs no infrastructure at all and is what actually
  gates regressions.

## 1. Inspection findings (source of truth used for every decision below)

Before writing any code, the actual project was inspected — not assumed:

- **`package.json`**: BullMQ `^6.1.2`, `ioredis ^6.0.0`, `node --test` globbing
  `src/**/__tests__/*.test.js` (already covers the new `queues/__tests__`,
  `workers/__tests__`, `services/__tests__` files with zero script changes needed).
- **`src/config/redis.js`**: shared cache client + `createBullMQConnection(label)` —
  reused as-is; the cleanup queue/worker call it with their own labels
  (`"cleanup-queue"`, `"cleanup-worker"`), exactly like the email/notification queues do.
- **`src/queues/email.queue.js` / `notification.queue.js`**, **`src/workers/email.worker.js`
  / `notification.worker.js`**, **`src/services/queueService.js`**: read in full. The
  cleanup queue/worker mirror their exact shape (lazily-constructed singleton, `null` if
  `REDIS_URL` unset, `close*()` idempotent no-ops, `default` export object for
  mockability).
- **Every model in `src/models/`** (`AuditLog`, `Booking`, `Category`,
  `CommissionSettlement`, `Complaint`, `Notification`, `Payment`, `Review`, `Service`,
  `User`) was grepped for `expire|TTL|temporary|temp`. Result: **the only genuinely
  temporary/disposable fields anywhere in the schema are on `User`**:
  `otpHash` / `otpExpires` / `otpPurpose` / `otpAttempts` and
  `passwordResetTokenHash` / `passwordResetExpires` — each already carrying its own
  explicit expiry. No separate token/session/temp-upload collection exists. No model has
  a TTL index. `Notification` has **no** existing retention policy — per spec, none was
  invented.
- **`server.js`**: exact boot sequence and graceful-shutdown ordering read and extended
  in place — see section 4.
- **`src/controllers/healthController.js` / `src/routes/healthRoutes.js`**: existing
  liveness/readiness split read and extended — see section 5.
- **`src/routes/dashboard.routes.js` / `src/controllers/dashboard.controller.js`**: the
  existing `protect + authorize("admin") + requirePermission("view_dashboard")` admin
  gate was reused rather than inventing a new permission or a separate admin surface —
  see section 6.
- **`.env.example` / `render.yaml`**: read in full; extended with the two new optional
  env vars only (`CLEANUP_WORKER_CONCURRENCY`, `CLEANUP_CRON`).

## 2. New files

| File | Purpose |
|---|---|
| `src/constants/cleanupJobs.js` | `CLEANUP_JOB_TYPES` — the only two job type strings the worker will ever execute: `cleanup:expired-records`, `cleanup:queue-jobs`. |
| `src/queues/cleanup.queue.js` | BullMQ `Queue` for maintenance work only. `getCleanupQueue()`, `scheduleCleanupJobs()` (BullMQ Job Scheduler, cron-based), `closeCleanupQueue()`. |
| `src/workers/cleanup.worker.js` | The only place a cleanup job becomes a real DB/queue operation. Hard-coded handlers only — no arbitrary collection/operator ever accepted from a payload. |
| `src/services/queueMonitor.service.js` | Read-only job-count stats (`getJobCounts`) for all three queues — never payloads, never credentials. |
| `src/queues/__tests__/cleanup.queue.unit.test.js` | Unit tests (Redis-unset path). |
| `src/workers/__tests__/cleanup.worker.unit.test.js` | Unit tests: unknown-type handling, expired-token clearing (mocked Mongo), queue-job trimming, worker lifecycle. |
| `src/services/__tests__/queueMonitor.unit.test.js` | Unit tests: unknown queue, unconfigured Redis, no-payload-leak assertion. |
| This report. |

## 3. Cleanup job types and safety policy

```
CLEANUP_JOB_TYPES.EXPIRED_AUTH_TOKENS = "cleanup:expired-records"
CLEANUP_JOB_TYPES.QUEUE_JOBS          = "cleanup:queue-jobs"
```

**`cleanup:expired-records`** — two separate, hard-coded `User.updateMany()` calls:

```js
User.updateMany(
  { otpExpires: { $ne: null, $lt: now } },
  { $set: { otpHash: null, otpExpires: null, otpPurpose: null, otpAttempts: 0 } }
);
User.updateMany(
  { passwordResetExpires: { $ne: null, $lt: now } },
  { $set: { passwordResetTokenHash: null, passwordResetExpires: null } }
);
```

Two calls, not one combined filter, so an expired OTP can never clear a still-valid,
unrelated password-reset token on the same user (and vice versa). **Never deletes a
`User` document.** Never touches any other field. Never touches any other collection.

**`cleanup:queue-jobs`** — trims old **completed/failed only** jobs off the
email/notification/cleanup queues via BullMQ's own `Queue#clean(grace, limit, type)`, as
an explicit, bounded safety net on top of the `removeOnComplete`/`removeOnFail` retention
each queue's `defaultJobOptions` already configures. `waiting`/`active`/`delayed` jobs
are **never** touched. An optional `data.queues` array is filtered against a hard-coded
allow-list (`{ email, notification, cleanup }`) — any unrecognized name (e.g. `"users"`,
`"payments"`) is silently dropped, never passed through to any Mongo/Redis call. Verified
by test: `processCleanupJob: cleanup:queue-jobs silently drops any unrecognized queue
name from the payload`.

**What this worker will NEVER touch**, by construction (no code path exists to reach
them): users (beyond the two field-unsets above), workers, admins, bookings, payments,
commissions, settlements, reviews, complaints, audit logs, notifications.

**Unknown job type handling** (this required one real bug fix mid-phase — see section 8):
returns `{ skipped: true, reason: "unknown_type" }` and the job is marked **completed**,
not failed/retried — mirroring `email.worker.js`'s own `PermanentEmailJobError` pattern of
never burning through BullMQ's `attempts`/`backoff` for something no retry could ever fix.

## 4. Scheduling (BullMQ Job Scheduler, not `setInterval`)

`scheduleCleanupJobs()` calls BullMQ's `Queue#upsertJobScheduler(schedulerId, { pattern },
{ name, data })` with a **fixed** scheduler id (`"cleanup:daily-maintenance"`). This is
what makes it safe under multiple processes (spec section 11 / 26): BullMQ stores job
schedulers in Redis keyed by that id, so every API/worker process calling
`scheduleCleanupJobs()` on boot **upserts the same schedule** rather than creating a
duplicate. Verified live: calling it twice in a row still leaves exactly **one** registered
scheduler (`queue.getJobSchedulers()` → length 1 — see section 8's output).

Default cron: `0 3 * * *` (daily, 03:00 server time) — overridable via `CLEANUP_CRON`
without a code change. Server.js calls `scheduleCleanupJobs()` once on boot, right after
`createCleanupWorker()`, not awaited (best-effort infrastructure setup, never blocks
`httpServer.listen`).

## 5. Health / readiness integration

`GET /api/v1/health` (liveness) is **unchanged** — its test asserts an exact key set
(`status`/`success`/`timestamp`), so nothing was added there; a liveness probe should
never depend on a downstream dependency anyway.

`GET /api/v1/health/ready` (readiness) gained one new field, `queues`, alongside the
existing `database` and `redis` fields:

```json
{ "success": true, "status": "ready", "database": "connected", "redis": "healthy",
  "queues": "healthy", "timestamp": "..." }
```

`queues` is `"not_configured"` (no `REDIS_URL`), `"degraded"` (Redis not ready, or a
queue failed to construct), or `"healthy"` — **never factored into the 200-vs-503 status
code or `success`**, same posture as `redis` already had: background email/notification
delivery has an inline fallback, and cleanup has no request-path dependency at all, so a
temporarily-unavailable queue must never hold traffic back from an otherwise-healthy
instance (spec section 14). Never exposes job counts, `REDIS_URL`, or any credential.

## 6. Admin queue diagnostics (not a public queue-management endpoint)

`GET /api/v1/admin/queues` — new route, added to the **existing**
`routes/dashboard.routes.js` router, so it inherits the exact same gate every other route
there already has: `protect` (401) → `authorize("admin")` (403) →
`requirePermission("view_dashboard")` (403). No new permission was invented (spec
guidance: reuse existing infrastructure rather than growing scope). Returns:

```json
{ "success": true, "queues": {
  "email":        { "available": true, "counts": { "waiting": 0, "active": 0, "completed": 12, "failed": 0, "delayed": 0 } },
  "notification": { "available": true, "counts": { ... } },
  "cleanup":      { "available": true, "counts": { ... }, "workerRunning": true }
}}
```

Only job **counts** — never a job's `data`/payload, never a credential. No mutation
endpoints exist (no delete/retry/pause) — per spec section 13, a full dashboard was
deliberately not built; this is the "safe diagnostic mechanism" the spec asked for.

## 7. Worker lifecycle & graceful shutdown

`createCleanupWorker()` / `closeCleanupWorker()` mirror
`createNotificationWorker()`/`closeNotificationWorker()` exactly: idempotent start (a
second call returns the existing instance), `null` if `REDIS_URL` unset, never throws on
close, `isCleanupWorkerRunning()` added as a small lifecycle-visibility getter (used only
by `queueMonitor.service.js`, never exposes the underlying `Worker` object itself).

`server.js` now starts the cleanup worker + schedules the recurring job right after the
notification worker, and closes it (waiting for any in-flight job, same as the other two
workers) right before MongoDB closes in the shutdown sequence — preserving the exact
"stop accepting new work, let active work finish, then close MongoDB, then close Redis"
ordering the existing email/notification shutdown code already established. No existing
shutdown step was reordered or removed.

## 8. Real-Redis verification (bug found and fixed)

A local `redis-server 7.0.15` was installed (Ubuntu apt, same as Phase 13A.5) and a
throwaway smoke script exercised the real queue/worker/scheduler end-to-end. **First run
surfaced a real bug**: the unknown-job-type path originally *threw* a
`PermanentCleanupJobError` from inside `processCleanupJob()`, which BullMQ then retried
(`attempts: 3`, exponential backoff) instead of completing immediately — the job sat in
`delayed` state waiting to retry something no retry could ever fix. Fixed by returning
`{ skipped: true, reason: "unknown_type" }` instead of throwing (mirroring
`email.worker.js`'s own convention), confirmed by re-running the same smoke script:

```
--- 2. Scheduler (idempotent upsert) ---
schedulerId (call 1): cleanup:daily-maintenance
schedulerId (call 2): cleanup:daily-maintenance
registered schedulers count (should be 1): 1

--- 3. Manually enqueue a real cleanup:queue-jobs job and observe completion ---
job state after processing: completed
job return value: {"email":{...},"notification":{...},"cleanup":{...}}

--- 4. Reject an unknown job type (must fail permanently, not hang retrying) ---
unknown-type job state (expect failed): completed
unknown-type job attemptsMade (expect 1, no wasted retries): 1

--- 5. Queue monitoring stats (job counts only) ---
{ "email": {"available": true, "counts": {...}},
  "notification": {"available": true, "counts": {...}},
  "cleanup": {"available": true, "counts": {...}, "workerRunning": true} }

--- 6. Graceful shutdown ---
isCleanupWorkerRunning() after close: false
```

The corresponding unit test (`processCleanupJob: unknown job type is skipped, never
throws, never retried`) was updated to assert this and is part of the regular suite.
`redis-server` and the throwaway script were removed after verification — nothing
Redis-specific was left running or committed.

## 9. Minor known cosmetic issue (LOW priority, not fixed)

`src/utils/logger.js#redact()` matches key names containing the substring `"otp"`
case-insensitively (defense-in-depth against ever logging a raw OTP). This means the
`cleanup:expired-records` job's log line shows `expiredOtpCleared: "[REDACTED]"` instead
of the real count, purely because the field name contains "Otp" — the actual returned
value from `processCleanupJob()` (used by BullMQ and asserted in tests) is unaffected;
only the log line's readability is. Not fixed in this phase per "make only targeted
fixes, do not perform a large refactor" — renaming the field would dodge the substring
match but reduces log clarity in a different way; flagged for a future pass if desired.

## 10. Full regression run

`npm test` (no `REDIS_URL`, the authoritative/CI-representative run): **251/251 passing,
0 failed** (up from 234 before this phase — 17 new tests added, zero existing tests
touched or broken). `npm run test:integration` (Phase 13A.5's real-Redis cache suite):
unaffected, still skips cleanly without `REDIS_URL` (15/15 skipped, 0 failed).

## 11. Deployment note

All three workers (email, notification, cleanup) currently start **inside this same Web
Service process** — `server.js`'s `start()` calls `createEmailWorker()`,
`createNotificationWorker()`, and now `createCleanupWorker()` + `scheduleCleanupJobs()`
back to back, same as Phase 13B-1/13B-2A already established. At current traffic/job
volume (a handful of email/notification jobs per user action, one cleanup run per day)
this is safe and requires no separate Render Background Worker — `render.yaml` documents
this explicitly next to the new `CLEANUP_WORKER_CONCURRENCY`/`CLEANUP_CRON` env vars. If a
future phase needs to split workers into a dedicated process (e.g. to scale worker
concurrency independently of HTTP traffic), that process would import and call
`createEmailWorker()` / `createNotificationWorker()` / `createCleanupWorker()` +
`scheduleCleanupJobs()` exactly as `server.js` does today, without an HTTP server attached
— no code in this phase blocks that path, and none of it was built now (spec section 25:
"do NOT automatically create unnecessary deployment services").

**Multi-instance note (spec section 26, informational only — not implemented this
phase):** if this Web Service is ever scaled to more than one instance, every instance
would run its own copy of all three workers. This is safe as designed today because (a)
BullMQ's own Redis-backed queue guarantees each job is delivered to exactly one worker
process regardless of how many are consuming the same queue, and (b)
`scheduleCleanupJobs()`'s `upsertJobScheduler` is idempotent per fixed scheduler id, so N
instances calling it on boot still produces exactly one recurring schedule, not N
duplicate cleanup runs per day. The one piece of this project that is **not**
multi-instance-safe is Socket.IO (each instance holds its own in-memory client list, with
no shared adapter) — already documented in the main README's "Socket.IO scaling note" and
explicitly out of scope for this phase (spec section 26: "Do NOT implement Socket.IO Redis
Adapter in this phase").
