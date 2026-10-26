import test from "node:test";
import assert from "node:assert/strict";
import { safeErrorReason } from "../safeErrorReason.js";

test("keeps the reason and drops the echoed input after the colon", () => {
  const err = new Error("Wrong number of segments in token: eyJhbGciOi.secret.value");
  assert.equal(safeErrorReason(err), "Wrong number of segments in token");
  assert.ok(!safeErrorReason(err).includes("secret"));
});

test("a message without a colon is returned as is", () => {
  assert.equal(safeErrorReason(new Error("Token used too late")), "Token used too late");
});

test("caps very long reasons", () => {
  assert.equal(safeErrorReason(new Error("x".repeat(500))).length, 120);
});

test("missing or non-error input gives a neutral reason", () => {
  assert.equal(safeErrorReason(undefined), "unknown");
  assert.equal(safeErrorReason({}), "unknown");
  assert.equal(safeErrorReason(null), "unknown");
});
