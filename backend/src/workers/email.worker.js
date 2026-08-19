import { Worker } from "bullmq";
import { EMAIL_QUEUE_NAME } from "../queues/email.queue.js";
import { createBullMQConnection } from "../config/redis.js";
import { EMAIL_JOB_TYPES } from "../constants/emailJobs.js";
// Imported as the default object (not named imports) so unit tests can
// mock individual methods with node:test's `t.mock.method(emailService,
// "sendVerificationOtpEmail", ...)` without needing an ESM mocking
// loader — same technique the existing test suite already uses for
// Mongoose Model methods (see __integration_tests__/redisRealInfra).
import emailService from "../services/email.service.js";
import User from "../models/User.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * EMAIL WORKER — PHASE 13B-1
 * ============================================================
 *
 * The ONLY place that turns a queued email job back into an actual
 * send. Does NOT reimplement email sending — every job handler below
 * just gathers the data a template needs and calls straight into the
 * existing src/services/email.service.js helpers (spec section 8:
 * "do not duplicate email sending logic").
 *
 * processEmailJob() is exported as a plain function (not just used
 * internally by the Worker) so src/services/queueService.js can call
 * it directly as a same-process fallback when BullMQ/Redis is
 * unavailable — one implementation of "how to send each email type",
 * reused whether the send happens via a real queued job or inline.
 *
 * AUTHORITATIVE DATA (spec section 7/8): job payloads carry only IDs
 * and the one piece of data that genuinely cannot be re-derived from
 * MongoDB — the raw OTP / raw password-reset link. Both are one-way
 * hashed before being persisted (see models/User.js — otpHash /
 * passwordResetTokenHash, via utils/tokens.js#hashSecret), so unlike
 * a booking or payment ID, there is no authoritative copy in Mongo
 * the worker could re-fetch; the raw value only ever exists for the
 * few seconds between generation and being emailed. Everything else
 * about the recipient (email, name) is re-fetched from MongoDB by
 * userId here rather than trusted from the payload, so a stale/forged
 * payload can never redirect an email to the wrong address.
 * ============================================================
 */

const CONCURRENCY = Number(process.env.EMAIL_WORKER_CONCURRENCY) || 5;

/**
 * Thrown for a job that can NEVER succeed no matter how many times
 * it's retried (missing required fields, referenced user no longer
 * exists). The worker catches this specifically and completes the
 * job instead of letting BullMQ burn through retries pointlessly
 * (spec section 9: "do not retry permanent validation errors
 * unnecessarily").
 */
class PermanentEmailJobError extends Error {
  constructor(message) {
    super(message);
    this.name = "PermanentEmailJobError";
  }
}

function requireFields(data, fields) {
  const missing = fields.filter((field) => data?.[field] === undefined || data?.[field] === null || data?.[field] === "");
  if (missing.length > 0) {
    throw new PermanentEmailJobError(`Missing required field(s): ${missing.join(", ")}`);
  }
}

async function loadRecipient(userId) {
  const user = await User.findById(userId).select("email name").lean();
  if (!user) {
    throw new PermanentEmailJobError(`User ${userId} not found`);
  }
  return user;
}

async function handleVerificationOtpJob(data) {
  requireFields(data, ["userId", "otp", "expiresMinutes"]);
  const user = await loadRecipient(data.userId);

  return emailService.sendVerificationOtpEmail({
    to: user.email,
    name: user.name,
    otp: data.otp,
    expiresMinutes: data.expiresMinutes,
  });
}

async function handlePasswordResetJob(data) {
  requireFields(data, ["userId", "resetUrl", "expiresMinutes"]);
  const user = await loadRecipient(data.userId);

  return emailService.sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetUrl: data.resetUrl,
    expiresMinutes: data.expiresMinutes,
  });
}

const HANDLERS = {
  [EMAIL_JOB_TYPES.VERIFICATION_OTP]: handleVerificationOtpJob,
  [EMAIL_JOB_TYPES.PASSWORD_RESET]: handlePasswordResetJob,
};

/**
 * Processes one email job. Accepts anything shaped like `{ name,
 * data }` — a real BullMQ Job, or a plain object built by
 * queueService's inline fallback (see queueService.js).
 *
 * Permanent (validation) errors are logged and swallowed — the job
 * is considered "handled" (nothing left to retry). Everything else
 * (Mongo hiccup, SMTP failure) is re-thrown so BullMQ's retry/backoff
 * policy (configured on the queue) takes over; the inline fallback
 * path also lets these propagate, matching the exact
 * catch-and-continue behavior auth.controller.js already had before
 * this phase.
 */
export async function processEmailJob(job) {
  const { name, data } = job;
  const handler = HANDLERS[name];

  if (!handler) {
    logger.error("Email worker received unknown job type — skipping", { type: name });
    return { skipped: true, reason: "unknown_type" };
  }

  try {
    const result = await handler(data);
    logger.info("Email job completed", { type: name, jobId: job.id });
    return result;
  } catch (error) {
    if (error instanceof PermanentEmailJobError) {
      logger.error("Email job permanently invalid — not retrying", {
        type: name,
        jobId: job.id,
        reason: error.message,
      });
      return { skipped: true, reason: "invalid_job" };
    }
    // Transient failure (Mongo down, SMTP provider error, etc). Never
    // log error.message's raw content here beyond what
    // email.service.js/logger already scrub — re-throw so BullMQ
    // marks the job failed and applies attempts/backoff.
    logger.warn("Email job failed — will retry if attempts remain", {
      type: name,
      jobId: job.id,
      error: error.message,
    });
    throw error;
  }
}

let worker = null;

/**
 * Creates (once) and returns the BullMQ Worker consuming the email
 * queue. Returns null if Redis isn't configured — matches every other
 * "optional infrastructure" module in this project (spec section 4):
 * an app without REDIS_URL must still boot and serve traffic, just
 * without background email delivery (queueService's inline fallback
 * covers that case).
 *
 * A failed job NEVER crashes this process (spec section 15) — BullMQ
 * itself already catches whatever processEmailJob() throws and turns
 * it into a "failed" job event; the listener below only logs it.
 */
export function createEmailWorker() {
  if (worker) return worker;

  const connection = createBullMQConnection("email-worker");
  if (!connection) {
    logger.warn("REDIS_URL is not set — email worker not started.");
    return null;
  }

  worker = new Worker(EMAIL_QUEUE_NAME, processEmailJob, {
    connection,
    concurrency: CONCURRENCY,
  });

  worker.on("completed", (job) => {
    logger.info("Email job marked completed", { jobId: job.id, type: job.name });
  });

  worker.on("failed", (job, error) => {
    logger.error("Email job marked failed", {
      jobId: job?.id,
      type: job?.name,
      attemptsMade: job?.attemptsMade,
      error: error?.message,
    });
  });

  worker.on("error", (error) => {
    // Worker-level errors (e.g. lost Redis connection) — distinct
    // from individual job failures above. Logged, never thrown
    // uncaught, so this can never take down the HTTP process (spec
    // section 15).
    logger.error("Email worker error", { error: error?.message });
  });

  return worker;
}

/**
 * Call once from server.js's graceful shutdown. Waits for any
 * in-flight job to finish (BullMQ's own close() behavior) before
 * closing the connection. No-ops safely if the worker was never
 * started.
 */
export async function closeEmailWorker() {
  if (!worker) return;
  try {
    await worker.close();
    logger.info("Email worker closed");
  } catch (error) {
    logger.warn("Email worker close() failed during shutdown", { error: error?.message });
  } finally {
    worker = null;
  }
}

// Default export (in addition to the named exports above) so
// queueService.js can call `emailWorker.processEmailJob(...)` through
// an object reference — same mockability pattern as email.service.js's
// default export (see the import comment near the top of this file):
// node:test's `t.mock.method(emailWorker, "processEmailJob", ...)`
// can then stand in for it in queueService's own unit tests without
// needing an ESM-mocking loader.
export default { createEmailWorker, closeEmailWorker, processEmailJob };
