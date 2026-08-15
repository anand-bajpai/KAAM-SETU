import test from "node:test";
import assert from "node:assert/strict";
import {
  generateRawToken,
  generateOtp,
  hashSecret,
  safeCompareHash,
  minutesFromNow,
} from "../tokens.js";

test("generateRawToken returns a hex string of the expected length", () => {
  const token = generateRawToken(32);
  assert.equal(typeof token, "string");
  assert.equal(token.length, 64); // 32 bytes -> 64 hex chars
  assert.match(token, /^[0-9a-f]+$/);
});

test("generateRawToken returns different values on each call", () => {
  const a = generateRawToken();
  const b = generateRawToken();
  assert.notEqual(a, b);
});

test("generateOtp returns a 6-digit numeric string by default", () => {
  const otp = generateOtp();
  assert.equal(otp.length, 6);
  assert.match(otp, /^\d{6}$/);
});

test("generateOtp preserves leading zeros", () => {
  // Run many times — statistically near-certain to hit a value < 100000
  // (which needs a leading-zero pad) across enough iterations.
  let sawLeadingZero = false;
  for (let i = 0; i < 500; i += 1) {
    const otp = generateOtp();
    assert.equal(otp.length, 6);
    if (otp.startsWith("0")) sawLeadingZero = true;
  }
  assert.ok(sawLeadingZero, "expected at least one 6-digit OTP with a leading zero across 500 samples");
});

test("hashSecret is deterministic for the same input", () => {
  assert.equal(hashSecret("123456"), hashSecret("123456"));
});

test("hashSecret produces different hashes for different inputs", () => {
  assert.notEqual(hashSecret("123456"), hashSecret("654321"));
});

test("hashSecret never returns the raw input", () => {
  const raw = "123456";
  assert.notEqual(hashSecret(raw), raw);
});

test("safeCompareHash returns true for a matching raw value + hash", () => {
  const raw = generateRawToken();
  const hash = hashSecret(raw);
  assert.equal(safeCompareHash(raw, hash), true);
});

test("safeCompareHash returns false for a non-matching raw value", () => {
  const hash = hashSecret(generateRawToken());
  assert.equal(safeCompareHash(generateRawToken(), hash), false);
});

test("safeCompareHash returns false for missing inputs instead of throwing", () => {
  assert.equal(safeCompareHash(null, "somehash"), false);
  assert.equal(safeCompareHash("someraw", null), false);
  assert.equal(safeCompareHash(undefined, undefined), false);
});

test("minutesFromNow returns a Date roughly N minutes in the future", () => {
  const before = Date.now();
  const result = minutesFromNow(10);
  const after = Date.now();

  const expectedMin = before + 10 * 60 * 1000;
  const expectedMax = after + 10 * 60 * 1000;

  assert.ok(result instanceof Date);
  assert.ok(result.getTime() >= expectedMin);
  assert.ok(result.getTime() <= expectedMax);
});
