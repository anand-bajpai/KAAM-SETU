import test from "node:test";
import assert from "node:assert/strict";
import { cleanStatusReason, MAX_STATUS_REASON_LENGTH } from "../booking.controller.js";

test("cleanStatusReason: trims whitespace from a normal reason", () => {
  assert.equal(cleanStatusReason("  Not available today  "), "Not available today");
});

test("cleanStatusReason: caps long text at the maximum length", () => {
  const long = "a".repeat(MAX_STATUS_REASON_LENGTH + 1000);
  const out = cleanStatusReason(long);
  assert.equal(out.length, MAX_STATUS_REASON_LENGTH);
});

test("cleanStatusReason: drops non-text input instead of storing it", () => {
  assert.equal(cleanStatusReason({ $gt: "" }), undefined);
  assert.equal(cleanStatusReason(12345), undefined);
  assert.equal(cleanStatusReason(["a", "b"]), undefined);
  assert.equal(cleanStatusReason(undefined), undefined);
});

test("cleanStatusReason: an empty or whitespace-only reason becomes undefined", () => {
  assert.equal(cleanStatusReason("   "), undefined);
  assert.equal(cleanStatusReason(""), undefined);
});
