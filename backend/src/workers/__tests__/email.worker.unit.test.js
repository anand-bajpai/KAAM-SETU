import test from "node:test";
import assert from "node:assert/strict";
import { processEmailJob, createEmailWorker, closeEmailWorker } from "../email.worker.js";
import emailService from "../../services/email.service.js";
import User from "../../models/User.js";
import { EMAIL_JOB_TYPES } from "../../constants/emailJobs.js";

/**
 * ============================================================
 * EMAIL WORKER — PHASE 13B-1
 * ============================================================
 * Exercises processEmailJob() directly — the same function BullMQ's
 * Worker calls for a real job AND queueService.js calls for its
 * inline fallback — with only the MongoDB (User.findById) and
 * email.service.js boundaries mocked, same technique as
 * __integration_tests__/redisRealInfra.integration.test.js already
 * uses for Mongoose Model methods. No real Redis/BullMQ Worker is
 * started in this file — that's covered by createEmailWorker()'s
 * "no REDIS_URL" test below, mirroring every other optional-
 * infrastructure module in this project.
 * ============================================================
 */

function chainableUserResult(user) {
  return {
    select: () => ({
      lean: () => Promise.resolve(user),
    }),
  };
}

function withEnv(vars, fn) {
  const original = {};
  for (const key of Object.keys(vars)) {
    original[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(original)) {
        if (original[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = original[key];
        }
      }
    });
}

test("processEmailJob: unknown job type is skipped, never throws", async () => {
  const result = await processEmailJob({ id: "j1", name: "not_a_real_type", data: {} });
  assert.deepEqual(result, { skipped: true, reason: "unknown_type" });
});

test("processEmailJob: verification OTP job missing required fields is skipped (permanent, not retried)", async (t) => {
  const findByIdMock = t.mock.method(User, "findById", () => chainableUserResult({ email: "a@b.com", name: "A" }));

  const result = await processEmailJob({
    id: "j2",
    name: EMAIL_JOB_TYPES.VERIFICATION_OTP,
    data: { userId: "u1" /* otp, expiresMinutes missing */ },
  });

  assert.deepEqual(result, { skipped: true, reason: "invalid_job" });
  assert.equal(findByIdMock.mock.callCount(), 0, "must validate before ever touching Mongo");
});

test("processEmailJob: verification OTP job for a deleted/missing user is skipped (permanent, not retried)", async (t) => {
  t.mock.method(User, "findById", () => chainableUserResult(null));

  const result = await processEmailJob({
    id: "j3",
    name: EMAIL_JOB_TYPES.VERIFICATION_OTP,
    data: { userId: "does-not-exist", otp: "123456", expiresMinutes: 10 },
  });

  assert.deepEqual(result, { skipped: true, reason: "invalid_job" });
});

test("processEmailJob: verification OTP job success — fetches recipient from Mongo, calls email.service with it", async (t) => {
  const findByIdMock = t.mock.method(User, "findById", () =>
    chainableUserResult({ email: "worker@example.com", name: "Rahul" })
  );
  const sendMock = t.mock.method(emailService, "sendVerificationOtpEmail", async () => ({ simulated: true }));

  const result = await processEmailJob({
    id: "j4",
    name: EMAIL_JOB_TYPES.VERIFICATION_OTP,
    data: { userId: "u4", otp: "998877", expiresMinutes: 10, secretHash: "abc123" },
  });

  assert.deepEqual(result, { simulated: true });
  assert.equal(findByIdMock.mock.callCount(), 1);
  assert.equal(findByIdMock.mock.calls[0].arguments[0], "u4");
  assert.equal(sendMock.mock.callCount(), 1);
  assert.deepEqual(sendMock.mock.calls[0].arguments[0], {
    to: "worker@example.com",
    name: "Rahul",
    otp: "998877",
    expiresMinutes: 10,
  });
});

test("processEmailJob: password reset job success — fetches recipient from Mongo, calls email.service with it", async (t) => {
  t.mock.method(User, "findById", () => chainableUserResult({ email: "worker@example.com", name: "Rahul" }));
  const sendMock = t.mock.method(emailService, "sendPasswordResetEmail", async () => ({ simulated: true }));

  const result = await processEmailJob({
    id: "j5",
    name: EMAIL_JOB_TYPES.PASSWORD_RESET,
    data: {
      userId: "u5",
      resetUrl: "https://app.kaamsetu.in/reset-password?token=raw-token",
      expiresMinutes: 30,
      secretHash: "def456",
    },
  });

  assert.deepEqual(result, { simulated: true });
  assert.equal(sendMock.mock.callCount(), 1);
  assert.deepEqual(sendMock.mock.calls[0].arguments[0], {
    to: "worker@example.com",
    name: "Rahul",
    resetUrl: "https://app.kaamsetu.in/reset-password?token=raw-token",
    expiresMinutes: 30,
  });
});

test("processEmailJob: transient failure (e.g. SMTP error) is re-thrown so BullMQ can retry", async (t) => {
  t.mock.method(User, "findById", () => chainableUserResult({ email: "worker@example.com", name: "Rahul" }));
  t.mock.method(emailService, "sendVerificationOtpEmail", async () => {
    throw new Error("SMTP provider timed out");
  });

  await assert.rejects(
    processEmailJob({
      id: "j6",
      name: EMAIL_JOB_TYPES.VERIFICATION_OTP,
      data: { userId: "u6", otp: "111111", expiresMinutes: 10 },
    }),
    /SMTP provider timed out/
  );
});

test("createEmailWorker: REDIS_URL unset -> returns null (worker not started, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeEmailWorker();
    const worker = createEmailWorker();
    assert.equal(worker, null);
  });
});

test("closeEmailWorker: no-ops safely when the worker was never started", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeEmailWorker();
    await assert.doesNotReject(closeEmailWorker());
  });
});
