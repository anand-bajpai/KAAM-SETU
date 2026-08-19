import test from "node:test";
import assert from "node:assert/strict";
import { sendNotification, notifyAdminsForCity } from "../notification.service.js";
import Notification from "../../models/Notification.js";
import User from "../../models/User.js";
import queueService from "../queueService.js";
import { ROOMS } from "../../constants/socketEvents.js";

/**
 * ============================================================
 * NOTIFICATION SERVICE — PHASE 13B-2A wiring
 * ============================================================
 * Verifies sendNotification() still always persists the Notification
 * document FIRST (source of truth, unchanged by this phase), then
 * hands the real-time emit off to queueService.queueNotificationEmit()
 * with the correct room/event/payload — with Notification.create,
 * User.find, and queueService.queueNotificationEmit all mocked, so
 * this never touches real MongoDB, BullMQ, or Socket.IO. Coverage of
 * what queueNotificationEmit() itself does with that call lives in
 * services/__tests__/queueService.unit.test.js.
 * ============================================================
 */

function fakeNotificationDoc(overrides = {}) {
  return {
    _id: "notif123",
    recipient: "user1",
    type: "booking_accepted",
    title: "Booking accepted",
    message: "Your booking was accepted",
    data: {},
    isRead: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

test("sendNotification: persists the Notification doc first, then queues the emit to the default user room", async (t) => {
  const createMock = t.mock.method(Notification, "create", async (doc) => fakeNotificationDoc(doc));
  const queueMock = t.mock.method(queueService, "queueNotificationEmit", async () => ({ queued: true, jobId: "j1" }));

  const result = await sendNotification({
    recipientId: "user1",
    event: "booking:accepted",
    type: "booking_accepted",
    title: "Booking accepted",
    message: "Your booking was accepted",
    data: { bookingId: "b1" },
  });

  assert.equal(createMock.mock.callCount(), 1);
  assert.equal(queueMock.mock.callCount(), 1);

  const call = queueMock.mock.calls[0].arguments[0];
  assert.equal(call.notificationId, "notif123");
  assert.equal(call.room, ROOMS.user("user1"));
  assert.equal(call.event, "booking:accepted");
  assert.deepEqual(call.payload, {
    bookingId: "b1",
    notificationId: "notif123",
    type: "booking_accepted",
    title: "Booking accepted",
    message: "Your booking was accepted",
    isRead: false,
    createdAt: result.createdAt,
  });

  // The persisted document is still returned to the caller, unchanged
  // by this phase.
  assert.equal(result._id, "notif123");
});

test("sendNotification: an explicit room (e.g. ROOMS.worker) overrides the default user room", async (t) => {
  t.mock.method(Notification, "create", async (doc) => fakeNotificationDoc(doc));
  const queueMock = t.mock.method(queueService, "queueNotificationEmit", async () => ({ queued: true, jobId: "j2" }));

  await sendNotification({
    recipientId: "worker1",
    room: ROOMS.worker("worker1"),
    event: "booking:new",
    type: "booking_new",
    title: "New booking",
    message: "A new booking is available",
  });

  assert.equal(queueMock.mock.calls[0].arguments[0].room, ROOMS.worker("worker1"));
});

test("sendNotification: queueNotificationEmit rejecting propagates (caller-level .catch(), matching existing controller usage)", async (t) => {
  t.mock.method(Notification, "create", async (doc) => fakeNotificationDoc(doc));
  t.mock.method(queueService, "queueNotificationEmit", async () => {
    throw new Error("boom");
  });

  await assert.rejects(
    sendNotification({
      recipientId: "user2",
      event: "payment:success",
      type: "payment_success",
      title: "Payment received",
      message: "Your payment was received",
    }),
    /boom/
  );
});

test("notifyAdminsForCity: notifies every eligible admin (matching city) plus every super_admin", async (t) => {
  const admins = [{ _id: "admin1" }, { _id: "superadmin1" }];
  t.mock.method(User, "find", () => ({
    select: () => Promise.resolve(admins),
  }));
  t.mock.method(Notification, "create", async (doc) => fakeNotificationDoc(doc));
  const queueMock = t.mock.method(queueService, "queueNotificationEmit", async () => ({ queued: true }));

  await notifyAdminsForCity({
    city: "Pune",
    event: "worker:verification_required",
    type: "worker_verification_required",
    title: "New worker pending verification",
    message: "A worker in Pune needs verification",
  });

  assert.equal(queueMock.mock.callCount(), 2);
  const rooms = queueMock.mock.calls.map((c) => c.arguments[0].room).sort();
  assert.deepEqual(rooms, [ROOMS.user("admin1"), ROOMS.user("superadmin1")].sort());
});
