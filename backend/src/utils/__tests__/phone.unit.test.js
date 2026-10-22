import test from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, isValidPhone, looksLikeEmail } from "../phone.js";

test("normalizePhone: empty/undefined input returns empty string", () => {
  assert.equal(normalizePhone(""), "");
  assert.equal(normalizePhone(undefined), "");
  assert.equal(normalizePhone(null), "");
});

test("normalizePhone: 10-digit Indian mobile number gets +91 prefix", () => {
  assert.equal(normalizePhone("9876543210"), "+919876543210");
});

test("normalizePhone: strips spaces, hyphens, parentheses", () => {
  assert.equal(normalizePhone("98765 43210"), "+919876543210");
  assert.equal(normalizePhone("(987) 654-3210"), "+919876543210");
});

test("normalizePhone: 11 digits with leading trunk 0", () => {
  assert.equal(normalizePhone("09876543210"), "+919876543210");
});

test("normalizePhone: 12 digits already carrying 91 country code", () => {
  assert.equal(normalizePhone("919876543210"), "+919876543210");
});

test("normalizePhone: already has a leading + is preserved", () => {
  assert.equal(normalizePhone("+919876543210"), "+919876543210");
});

test("normalizePhone: same number in different formats normalizes identically", () => {
  const variants = ["9876543210", "98765 43210", "(987) 654-3210", "+91 98765 43210", "919876543210"];
  const normalized = variants.map(normalizePhone);
  for (const value of normalized) {
    assert.equal(value, "+919876543210");
  }
});

test("isValidPhone: empty string is valid (phone stays optional)", () => {
  assert.equal(isValidPhone(""), true);
});

test("isValidPhone: normalized Indian number is valid", () => {
  assert.equal(isValidPhone("+919876543210"), true);
});

test("isValidPhone: garbage input is rejected", () => {
  assert.equal(isValidPhone("abc"), false);
  assert.equal(isValidPhone("123"), false);
});

test("looksLikeEmail: detects an email-shaped identifier", () => {
  assert.equal(looksLikeEmail("user@example.com"), true);
});

test("looksLikeEmail: a phone number is not mistaken for an email", () => {
  assert.equal(looksLikeEmail("+919876543210"), false);
  assert.equal(looksLikeEmail("9876543210"), false);
});

test("isValidPhone: a bare 9-digit number with no country code is rejected (audit fix)", () => {
  assert.equal(isValidPhone(normalizePhone("969324437")), false);
  assert.equal(isValidPhone("969324437"), false);
});

test("isValidPhone: a 10-digit Indian mobile is accepted once normalized", () => {
  assert.equal(isValidPhone(normalizePhone("9876543210")), true);
});
