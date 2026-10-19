import test from "node:test";
import assert from "node:assert/strict";
import { queueEmail, queueNotificationEmit } from "../queueService.js";
import emailQueue from "../../queues/email.queue.js";
import emailWorker from "../../workers/email.worker.js";
import notificationQueue from "../../queues/notification.queue.js";
import notificationWorker from "../../workers/notification.worker.js";
import { EMAIL_JOB_TYPES } from "../../constants/emailJobs.js";

/**
 * ============================================================
 * QUEUE SERVICE — PHASE 13B-1
 * ============================================================
 * Unit-tests queueEmail()'s ROUTING logic only — with
 * emailQueue.getEmailQueue() and emailWorker.processEmailJob() both
 * mocked (via their default-export objects, so no ESM-mocking loader
 * is needed), this file never touches real Redis, BullMQ, MongoDB, or
 * SMTP. Coverage of what happens *inside* processEmailJob() lives in
 * workers/__tests__/email.worker.unit.test.js; coverage of a real
 * BullMQ Queue belongs in an integration test gated on REDIS_URL
 * (not added here — no live Redis in this environment either, same
 * as email.queue.unit.test.js).
 * ============================================================
 */

function deferred() {
  let resolve;
  const promise = new Promise((res) => (resolve = res));
  return { promise, resolve };
}

test("queueEmail: unknown type is rejected without touching the queue or the worker", async (t) => {
  const getQueueMock = t.mock.method(emailQueue, "getEmailQueue", () => {
    throw new Error("should not be called");
  });
  const processMock = t.mock.method(emailWorker, "processEmailJob", async () => {});

  const result = await queueEmail("not_a_real_type", { userId: "u1" });

  assert.deepEqual(result, { queued: false, reason: "unknown_type" });
  assert.equal(getQueueMock.mock.callCount(), 0);
  assert.equal(processMock.mock.callCount(), 0);
});

test("queueEmail: queue available -> adds a job with a deterministic id and does not fall back inline", async (t) => {
  const addCalls = [];
  const fakeQueue = {
    add: async (name, data, opts) => {
      addCalls.push({ name, data, opts });
      return { id: opts.jobId || "auto-id" };
    },
  };
  t.mock.method(emailQueue, "getEmailQueue", () => fakeQueue);
  const processMock = t.mock.method(emailWorker, "processEmailJob", async () => {});

  const payload = { userId: "u1", otp: "123456", expiresMinutes: 10, secretHash: "hash-aaaa1111bbbb2222" };
  const result = await queueEmail(EMAIL_JOB_TYPES.VERIFICATION_OTP, payload);

  assert.equal(result.queued, true);
  assert.equal(addCalls.length, 1);
  assert.equal(addCalls[0].name, EMAIL_JOB_TYPES.VERIFICATION_OTP);
  assert.deepEqual(addCalls[0].data, payload);
  assert.equal(addCalls[0].opts.jobId, `email-${EMAIL_JOB_TYPES.VERIFICATION_OTP}-u1-hash-aaaa1111bbb`);
  assert.equal(addCalls[0].opts.jobId.includes(":"), false, "BullMQ rejects custom job ids containing ':'");
  assert.equal(processMock.mock.callCount(), 0, "must not also run the inline fallback when enqueue succeeds");
});

test("queueEmail: duplicate enqueue of the SAME secret (same userId + secretHash) reuses the same job id", async (t) => {
  const jobIds = [];
  const fakeQueue = {
    add: async (_name, _data, opts) => {
      jobIds.push(opts.jobId);
      return { id: opts.jobId };
    },
  };
  t.mock.method(emailQueue, "getEmailQueue", () => fakeQueue);
  t.mock.method(emailWorker, "processEmailJob", async () => {});

  const payload = { userId: "u9", resetUrl: "https://x/reset?token=t", expiresMinutes: 30, secretHash: "same-hash-value" };
  await queueEmail(EMAIL_JOB_TYPES.PASSWORD_RESET, payload);
  await queueEmail(EMAIL_JOB_TYPES.PASSWORD_RESET, payload);

  assert.equal(jobIds[0], jobIds[1], "same secretHash must yield the same jobId — BullMQ dedupes on jobId");
});

test("queueEmail: a DIFFERENT secret for the same user (e.g. a resent OTP) gets a different job id", async (t) => {
  const jobIds = [];
  const fakeQueue = {
    add: async (_name, _data, opts) => {
      jobIds.push(opts.jobId);
      return { id: opts.jobId };
    },
  };
  t.mock.method(emailQueue, "getEmailQueue", () => fakeQueue);
  t.mock.method(emailWorker, "processEmailJob", async () => {});

  await queueEmail(EMAIL_JOB_TYPES.VERIFICATION_OTP, { userId: "u2", otp: "111111", expiresMinutes: 10, secretHash: "hash-one" });
  await queueEmail(EMAIL_JOB_TYPES.VERIFICATION_OTP, { userId: "u2", otp: "222222", expiresMinutes: 10, secretHash: "hash-two" });

  assert.notEqual(jobIds[0], jobIds[1], "a resend must not be deduped against the original OTP job");
});

test("queueEmail: queue unavailable (no Redis) -> falls back to inline send, fire-and-forget (does not block)", async (t) => {
  t.mock.method(emailQueue, "getEmailQueue", () => null);
  const gate = deferred();
  const processMock = t.mock.method(emailWorker, "processEmailJob", async (job) => {
    await gate.promise; // simulate a slow inline send
    return { simulated: true, job };
  });

  const payload = { userId: "u3", otp: "555555", expiresMinutes: 10 };
  const result = await queueEmail(EMAIL_JOB_TYPES.VERIFICATION_OTP, payload);

  // queueEmail already resolved even though processEmailJob's promise
  // is still pending behind `gate` — proves the fallback is genuinely
  // fire-and-forget, not awaited.
  assert.deepEqual(result, { queued: false, reason: "inline_fallback" });
  assert.equal(processMock.mock.callCount(), 1);
  assert.equal(processMock.mock.calls[0].arguments[0].name, EMAIL_JOB_TYPES.VERIFICATION_OTP);
  assert.deepEqual(processMock.mock.calls[0].arguments[0].data, payload);

  gate.resolve();
  await new Promise((resolve) => setImmediate(resolve));
});

test("queueEmail: queue.add() throws -> falls back to inline send instead of losing the email", async (t) => {
  const fakeQueue = {
    add: async () => {
      throw new Error("Redis connection reset");
    },
  };
  t.mock.method(emailQueue, "getEmailQueue", () => fakeQueue);
  const processMock = t.mock.method(emailWorker, "processEmailJob", async () => ({ simulated: true }));

  const result = await queueEmail(EMAIL_JOB_TYPES.PASSWORD_RESET, {
    userId: "u7",
    resetUrl: "https://x/reset?token=t",
    expiresMinutes: 30,
  });

  assert.deepEqual(result, { queued: false, reason: "inline_fallback" });
  assert.equal(processMock.mock.callCount(), 1);
});

test("queueEmail: inline fallback failure is caught and never becomes an unhandled rejection", async (t) => {
  t.mock.method(emailQueue, "getEmailQueue", () => null);
  t.mock.method(emailWorker, "processEmailJob", async () => {
    throw new Error("boom");
  });

  await assert.doesNotReject(
    queueEmail(EMAIL_JOB_TYPES.VERIFICATION_OTP, { userId: "u8", otp: "000000", expiresMinutes: 10 })
  );

  // give the unawaited inline promise's rejection handler a tick to run
  await new Promise((resolve) => setImmediate(resolve));
});

/**
 * ============================================================
 * queueNotificationEmit — PHASE 13B-2A
 * ============================================================
 * Same "routing logic only, mock the queue/worker default objects"
 * technique as queueEmail() above. Coverage of what happens *inside*
 * processNotificationJob() lives in workers/__tests__/notification.worker.unit.test.js.
 * ============================================================
 */

function deferredNotification() {
  let resolve;
  const promise = new Promise((res) => (resolve = res));
  return { promise, resolve };
}

test("queueNotificationEmit: queue available -> adds a job keyed by notificationId and does not fall back inline", async (t) => {
  const addCalls = [];
  const fakeQueue = {
    add: async (name, data, opts) => {
      addCalls.push({ name, data, opts });
      return { id: opts.jobId || "auto-id" };
    },
  };
  t.mock.method(notificationQueue, "getNotificationQueue", () => fakeQueue);
  const processMock = t.mock.method(notificationWorker, "processNotificationJob", async () => {});

  const payload = { notificationId: "n1", type: "booking_accepted", title: "t", message: "m", isRead: false };
  const result = await queueNotificationEmit({
    notificationId: "n1",
    room: "user:u1",
    event: "booking:accepted",
    payload,
  });

  assert.equal(result.queued, true);
  assert.equal(addCalls.length, 1);
  assert.equal(addCalls[0].name, "booking:accepted");
  assert.deepEqual(addCalls[0].data, { room: "user:u1", event: "booking:accepted", payload });
  assert.equal(addCalls[0].opts.jobId, "notification-n1");
  assert.equal(addCalls[0].opts.jobId.includes(":"), false, "BullMQ rejects custom job ids containing ':'");
  assert.equal(processMock.mock.callCount(), 0, "must not also run the inline fallback when enqueue succeeds");
});

test("queueNotificationEmit: duplicate enqueue for the SAME notificationId reuses the same job id", async (t) => {
  const jobIds = [];
  const fakeQueue = {
    add: async (_name, _data, opts) => {
      jobIds.push(opts.jobId);
      return { id: opts.jobId };
    },
  };
  t.mock.method(notificationQueue, "getNotificationQueue", () => fakeQueue);
  t.mock.method(notificationWorker, "processNotificationJob", async () => {});

  const args = { notificationId: "n9", room: "user:u9", event: "review:received", payload: { notificationId: "n9" } };
  await queueNotificationEmit(args);
  await queueNotificationEmit(args);

  assert.equal(jobIds[0], jobIds[1], "same notificationId must yield the same jobId — BullMQ dedupes on jobId");
});

test("queueNotificationEmit: queue unavailable (no Redis) -> falls back to inline emit, fire-and-forget (does not block)", async (t) => {
  t.mock.method(notificationQueue, "getNotificationQueue", () => null);
  const gate = deferredNotification();
  const processMock = t.mock.method(notificationWorker, "processNotificationJob", async (job) => {
    await gate.promise; // simulate a slow inline emit
    return { emitted: true, job };
  });

  const payload = { notificationId: "n3" };
  const result = await queueNotificationEmit({
    notificationId: "n3",
    room: "worker:w3",
    event: "booking:new",
    payload,
  });

  // queueNotificationEmit already resolved even though
  // processNotificationJob's promise is still pending behind `gate` —
  // proves the fallback is genuinely fire-and-forget, not awaited.
  assert.deepEqual(result, { queued: false, reason: "inline_fallback" });
  assert.equal(processMock.mock.callCount(), 1);
  assert.equal(processMock.mock.calls[0].arguments[0].name, "booking:new");
  assert.deepEqual(processMock.mock.calls[0].arguments[0].data, { room: "worker:w3", event: "booking:new", payload });

  gate.resolve();
  await new Promise((resolve) => setImmediate(resolve));
});

test("queueNotificationEmit: queue.add() throws -> falls back to inline emit instead of losing the real-time nudge", async (t) => {
  const fakeQueue = {
    add: async () => {
      throw new Error("Redis connection reset");
    },
  };
  t.mock.method(notificationQueue, "getNotificationQueue", () => fakeQueue);
  const processMock = t.mock.method(notificationWorker, "processNotificationJob", async () => ({ emitted: true }));

  const result = await queueNotificationEmit({
    notificationId: "n7",
    room: "admin",
    event: "complaint:created",
    payload: { notificationId: "n7" },
  });

  assert.deepEqual(result, { queued: false, reason: "inline_fallback" });
  assert.equal(processMock.mock.callCount(), 1);
});

test("queueNotificationEmit: inline fallback failure is caught and never becomes an unhandled rejection", async (t) => {
  t.mock.method(notificationQueue, "getNotificationQueue", () => null);
  t.mock.method(notificationWorker, "processNotificationJob", async () => {
    throw new Error("boom");
  });

  await assert.doesNotReject(
    queueNotificationEmit({
      notificationId: "n8",
      room: "user:u8",
      event: "payment:success",
      payload: { notificationId: "n8" },
    })
  );

  // give the unawaited inline promise's rejection handler a tick to run
  await new Promise((resolve) => setImmediate(resolve));
});
