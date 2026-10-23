import test from "node:test";
import assert from "node:assert/strict";
import {
  CLOCK_GOOGLE_FAILURE,
  GENERIC_GOOGLE_FAILURE,
  googleRejectionMessage,
} from "../googleRejection.js";

test("a token that looks issued in the future or expired gets the clock advice", () => {
  assert.equal(googleRejectionMessage(new Error("Token used too early, 1700000000 < 1700000300")), CLOCK_GOOGLE_FAILURE);
  assert.equal(googleRejectionMessage(new Error("Token used too late, 1700000000 > 1699999000")), CLOCK_GOOGLE_FAILURE);
  assert.equal(googleRejectionMessage(new Error("Token expired")), CLOCK_GOOGLE_FAILURE);
});

test("other verification failures keep the generic message", () => {
  assert.equal(googleRejectionMessage(new Error("Wrong recipient, payload.aud != client")), GENERIC_GOOGLE_FAILURE);
  assert.equal(googleRejectionMessage(new Error("Invalid token signature")), GENERIC_GOOGLE_FAILURE);
  assert.equal(googleRejectionMessage(undefined), GENERIC_GOOGLE_FAILURE);
});
