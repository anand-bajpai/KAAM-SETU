import test from "node:test";
import assert from "node:assert/strict";
import {
  loginLimiter,
  registerLimiter,
  otpRequestLimiter,
  otpVerifyLimiter,
  LOGIN_LIMITER_OPTIONS,
  REGISTER_LIMITER_OPTIONS,
  OTP_REQUEST_LIMITER_OPTIONS,
  OTP_VERIFY_LIMITER_OPTIONS,
} from "../rateLimiters.js";

/**
 * express-rate-limit middleware is normally exercised with real HTTP
 * requests (supertest), which this sandbox doesn't have wired up (see
 * PHASE_9B_TEST_PLAN.md and friends), and the built middleware
 * function itself doesn't expose its resolved options for
 * introspection. So middleware/rateLimiters.js exports the plain
 * config objects alongside the built middleware specifically so this
 * can be tested without a live HTTP server — these assertions are
 * exactly the policy documented in that file's comments (spec section
 * 29).
 */

test("loginLimiter and registerLimiter are valid Express middleware", () => {
  assert.equal(typeof loginLimiter, "function");
  assert.equal(typeof registerLimiter, "function");
});

test("login: only failed attempts count (skipSuccessfulRequests)", () => {
  assert.equal(LOGIN_LIMITER_OPTIONS.skipSuccessfulRequests, true);
});

test("register: every attempt counts, including successful ones", () => {
  assert.notEqual(REGISTER_LIMITER_OPTIONS.skipSuccessfulRequests, true);
});

test("login window is 15 minutes, register window is 1 hour", () => {
  assert.equal(LOGIN_LIMITER_OPTIONS.windowMs, 15 * 60 * 1000);
  assert.equal(REGISTER_LIMITER_OPTIONS.windowMs, 60 * 60 * 1000);
});

test("both limiters have a positive, finite max — never unlimited or zero", () => {
  for (const options of [LOGIN_LIMITER_OPTIONS, REGISTER_LIMITER_OPTIONS]) {
    assert.ok(Number.isFinite(options.max));
    assert.ok(options.max > 0);
  }
});

test("both limiters are not overly aggressive (spec section 29) — at least 5 attempts allowed", () => {
  // Guards against an accidental future edit setting max=1 and locking
  // out normal users on a shared IP/NAT.
  assert.ok(LOGIN_LIMITER_OPTIONS.max >= 5);
  assert.ok(REGISTER_LIMITER_OPTIONS.max >= 5);
});

test("both limiters return a generic, non-leaky message body", () => {
  for (const options of [LOGIN_LIMITER_OPTIONS, REGISTER_LIMITER_OPTIONS]) {
    assert.equal(options.message.success, false);
    assert.equal(typeof options.message.message, "string");
  }
});

// ============================================================
// PHASE 10B — OTP request / verify limiters
// ============================================================

test("otpRequestLimiter and otpVerifyLimiter are valid Express middleware", () => {
  assert.equal(typeof otpRequestLimiter, "function");
  assert.equal(typeof otpVerifyLimiter, "function");
});

test("otp request limiter matches spec section 10: 3 requests / 10 minutes", () => {
  assert.equal(OTP_REQUEST_LIMITER_OPTIONS.windowMs, 10 * 60 * 1000);
  assert.equal(OTP_REQUEST_LIMITER_OPTIONS.max, 3);
});

test("otp request limiter counts every request, not just failures (spec section 24: response never reveals account existence)", () => {
  assert.notEqual(OTP_REQUEST_LIMITER_OPTIONS.skipSuccessfulRequests, true);
});

test("otp verify limiter is more generous than the request limiter, but still bounded", () => {
  assert.ok(Number.isFinite(OTP_VERIFY_LIMITER_OPTIONS.max));
  assert.ok(OTP_VERIFY_LIMITER_OPTIONS.max > OTP_REQUEST_LIMITER_OPTIONS.max);
});

test("both new limiters return a generic, non-leaky message body", () => {
  for (const options of [OTP_REQUEST_LIMITER_OPTIONS, OTP_VERIFY_LIMITER_OPTIONS]) {
    assert.equal(options.message.success, false);
    assert.equal(typeof options.message.message, "string");
  }
});
