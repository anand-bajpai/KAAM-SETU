import test from "node:test";
import assert from "node:assert/strict";
import {
  sendEmail,
  sendVerificationOtpEmail,
  sendPasswordResetEmail,
} from "../email.service.js";

/**
 * ============================================================
 * EMAIL SERVICE LOGGING SAFETY — PHASE 10D-2 cleanup
 * ============================================================
 * These tests exercise the dev-fallback / not-configured branch of
 * sendEmail() (EMAIL_HOST/EMAIL_USER/EMAIL_PASSWORD deliberately left
 * unset), which is deterministic and network-free — the only path
 * that can be tested reliably in this environment without either
 * mocking nodemailer's ESM export or making a real network call.
 * That's sufficient to cover this cleanup's actual requirement: NO
 * recipient/subject/body/OTP/link is ever logged, in any environment,
 * including this dev-convenience path (which used to console.warn the
 * OTP/reset link directly — that behavior is what's being removed
 * here).
 * ============================================================
 */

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
  try {
    return fn();
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  }
}

async function captureConsole(fn) {
  const calls = { log: [], error: [] };
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args) => calls.log.push(args);
  console.error = (...args) => calls.error.push(args);
  try {
    await fn();
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  return calls;
}

const unconfigured = {
  EMAIL_HOST: undefined,
  EMAIL_USER: undefined,
  EMAIL_PASSWORD: undefined,
};

test("sendEmail: dev fallback simulates a send and never logs the recipient, subject, or body", async () => {
  await withEnv({ ...unconfigured, LOG_LEVEL: "info", NODE_ENV: "development" }, async () => {
    let result;
    const calls = await captureConsole(async () => {
      result = await sendEmail({
        to: "worker@example.com",
        subject: "Verify your KaamSetu email address",
        html: "<p>123456</p>",
        text: "Your code is 123456",
        type: "verification_otp",
      });
    });

    assert.deepEqual(result, { simulated: true });
    const combined = JSON.stringify([...calls.log, ...calls.error]);
    assert.doesNotMatch(combined, /worker@example\.com/);
    assert.doesNotMatch(combined, /123456/);
    assert.doesNotMatch(combined, /Verify your KaamSetu/);
  });
});

test("sendEmail: dev fallback logs a safe warn with only provider/type", async () => {
  await withEnv({ ...unconfigured, LOG_LEVEL: "info", NODE_ENV: "development" }, async () => {
    const calls = await captureConsole(() =>
      sendEmail({ to: "a@b.com", subject: "x", text: "y", type: "verification_otp" })
    );

    assert.equal(calls.error.length, 1); // warn routes through console.error sink
    const line = calls.error[0][0];
    assert.match(line, /\[WARN\]/);
    assert.match(line, /provider=smtp/);
    assert.match(line, /type=verification_otp/);
    assert.doesNotMatch(line, /to=/);
    assert.doesNotMatch(line, /subject=/);
  });
});

test("sendEmail: throws and logs 'error' in production instead of silently simulating", async () => {
  await withEnv({ ...unconfigured, LOG_LEVEL: "info", NODE_ENV: "production" }, async () => {
    let thrown = null;
    const calls = await captureConsole(async () => {
      try {
        await sendEmail({ to: "a@b.com", subject: "x", text: "y", type: "password_reset" });
      } catch (error) {
        thrown = error;
      }
    });

    assert.ok(thrown);
    assert.equal(calls.error.length, 1);
    const parsed = JSON.parse(calls.error[0][0]);
    assert.equal(parsed.level, "error");
    assert.equal(parsed.type, "password_reset");
    assert.equal(parsed.to, undefined);
  });
});

test("sendVerificationOtpEmail: never leaks the OTP into any log line, even in the dev-fallback path", async () => {
  await withEnv({ ...unconfigured, LOG_LEVEL: "info", NODE_ENV: "development" }, async () => {
    const calls = await captureConsole(() =>
      sendVerificationOtpEmail({ to: "worker@example.com", name: "Rahul", otp: "998877", expiresMinutes: 10 })
    );

    const combined = JSON.stringify([...calls.log, ...calls.error]);
    assert.doesNotMatch(combined, /998877/);
    assert.doesNotMatch(combined, /worker@example\.com/);
    assert.match(calls.error[0][0], /type=verification_otp/);
  });
});

test("sendPasswordResetEmail: never leaks the reset link into any log line", async () => {
  await withEnv({ ...unconfigured, LOG_LEVEL: "info", NODE_ENV: "development" }, async () => {
    const calls = await captureConsole(() =>
      sendPasswordResetEmail({
        to: "worker@example.com",
        name: "Rahul",
        resetUrl: "https://app.kaamsetu.in/reset-password?token=super-secret-raw-token",
        expiresMinutes: 30,
      })
    );

    const combined = JSON.stringify([...calls.log, ...calls.error]);
    assert.doesNotMatch(combined, /super-secret-raw-token/);
    assert.doesNotMatch(combined, /worker@example\.com/);
    assert.match(calls.error[0][0], /type=password_reset/);
  });
});
