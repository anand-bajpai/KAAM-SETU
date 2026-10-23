import test from "node:test";
import assert from "node:assert/strict";
import { shouldAskLocation } from "../locationSetup.js";

test("a customer with no saved location is asked", () => {
  assert.equal(shouldAskLocation({ role: "user", savedLocation: null }), true);
});

test("a customer who already has a location is not asked again", () => {
  assert.equal(shouldAskLocation({ role: "user", savedLocation: { area: "Lajpat Nagar", city: "New Delhi" } }), false);
});

test("workers and staff are never asked for the customer location step", () => {
  assert.equal(shouldAskLocation({ role: "worker", savedLocation: null }), false);
  assert.equal(shouldAskLocation({ role: "admin", savedLocation: null }), false);
});
