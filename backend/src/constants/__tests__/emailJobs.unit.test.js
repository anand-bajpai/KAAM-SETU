import test from "node:test";
import assert from "node:assert/strict";
import { EMAIL_JOB_TYPES, EMAIL_JOB_TYPE_VALUES } from "../emailJobs.js";

/**
 * ============================================================
 * EMAIL JOB TYPES — PHASE 13B-1
 * ============================================================
 * Guards the "only email types that already exist in this project"
 * constraint (spec section 6) — if someone adds a new type here in a
 * future phase without a corresponding real workflow, this at least
 * documents the exhaustive set so it's an intentional, reviewable
 * change, not an accidental one.
 * ============================================================
 */

test("EMAIL_JOB_TYPES: contains exactly the email flows that exist in this project today", () => {
  assert.deepEqual(Object.keys(EMAIL_JOB_TYPES).sort(), ["PASSWORD_RESET", "VERIFICATION_OTP"]);
  assert.equal(EMAIL_JOB_TYPES.VERIFICATION_OTP, "email_verification_otp");
  assert.equal(EMAIL_JOB_TYPES.PASSWORD_RESET, "password_reset");
});

test("EMAIL_JOB_TYPES: is frozen (no accidental mutation of the type registry)", () => {
  assert.throws(() => {
    EMAIL_JOB_TYPES.NEW_TYPE = "something";
  }, TypeError);
});

test("EMAIL_JOB_TYPE_VALUES: mirrors the values of EMAIL_JOB_TYPES", () => {
  assert.deepEqual(
    [...EMAIL_JOB_TYPE_VALUES].sort(),
    Object.values(EMAIL_JOB_TYPES).sort()
  );
});
