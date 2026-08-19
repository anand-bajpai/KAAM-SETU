/**
 * ============================================================
 * CLEANUP JOB TYPES — PHASE 13B-2B
 * ============================================================
 *
 * Single source of truth for which maintenance "types" the cleanup
 * queue/worker know how to handle — mirrors
 * constants/emailJobs.js's role exactly (spec section 9: "use
 * explicit job types... reject unknown cleanup job types safely").
 *
 * IMPORTANT (spec section 9/10): this list is DELIBERATELY limited to
 * maintenance operations that are actually backed by something real
 * in this codebase today:
 *
 *   - EXPIRED_AUTH_TOKENS clears out stale otp / passwordReset
 *     fields on models/User.js once they're past their own
 *     `otpExpires`/`passwordResetExpires` — the ONLY fields in the
 *     entire schema set that are explicitly temporary/disposable
 *     (verified by inspecting every model before writing this file —
 *     see PHASE_13B2B report). This never deletes a User document,
 *     only unsets already-expired, already-useless secret-hash
 *     fields on it.
 *   - QUEUE_JOBS trims old completed/failed BullMQ jobs across the
 *     email/notification/cleanup queues using BullMQ's own
 *     Queue#clean(), as a bounded, explicit safety net on top of the
 *     `removeOnComplete`/`removeOnFail` retention already configured
 *     on every queue (see queues/email.queue.js,
 *     queues/notification.queue.js, queues/cleanup.queue.js).
 *
 * The cleanup worker's HANDLERS map (workers/cleanup.worker.js) is
 * keyed EXACTLY off these values and nothing else — no arbitrary
 * model/collection name or Mongo operation is ever accepted from a
 * job payload (spec section 10). A job whose `name` isn't one of
 * these values is rejected as invalid, never executed.
 * ============================================================
 */

export const CLEANUP_JOB_TYPES = Object.freeze({
  EXPIRED_AUTH_TOKENS: "cleanup:expired-records",
  QUEUE_JOBS: "cleanup:queue-jobs",
});

export const CLEANUP_JOB_TYPE_VALUES = Object.freeze(Object.values(CLEANUP_JOB_TYPES));

export default CLEANUP_JOB_TYPES;
