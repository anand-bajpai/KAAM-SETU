import test from "node:test";
import assert from "node:assert/strict";
import { sendNotification } from "../notification.service.js";

// The guard returns before any database call, so these run without MongoDB.
test("sendNotification with no recipient and no room returns null instead of throwing", async () => {
  const result = await sendNotification({ event: "booking:update", type: "booking_updated", title: "t", message: "m" });
  assert.equal(result, null);
});

test("sendNotification with an empty recipient returns null", async () => {
  const result = await sendNotification({ recipientId: undefined, room: undefined, event: "x", type: "y" });
  assert.equal(result, null);
});
