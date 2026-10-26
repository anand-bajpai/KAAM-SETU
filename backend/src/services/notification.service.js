import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { ROOMS } from "../constants/socketEvents.js";
import logger from "../utils/logger.js";
// Imported as the default object (not a named import) so unit tests
// can mock queueNotificationEmit with node:test's `t.mock.method(...)`
// without an ESM-mocking loader — same mockability rationale as every
// other default-object import in this project (see e.g.
// workers/email.worker.js's own import comment).
import queueService from "./queueService.js";

/**
 * ============================================================
 * NOTIFICATION SERVICE
 * ============================================================
 *
 * The single place booking/worker controllers go through to notify
 * someone. Every call here:
 *
 *   1. Saves a Notification document (durable — survives the
 *      recipient being offline). This step is always synchronous and
 *      always awaited — MongoDB is, and remains, the source of truth.
 *   2. Hands the matching Socket.IO event off to
 *      services/queueService.js#queueNotificationEmit (PHASE 13B-2A),
 *      which either queues it (BullMQ/Redis available) or emits it
 *      inline right away (not available) — either way, IF the
 *      recipient is currently connected. Socket.IO may not be ready
 *      yet, or the room may simply have no one in it — both are fine,
 *      both are silently skipped (see workers/notification.worker.js),
 *      since the DB row from step 1 is what actually matters for
 *      "notification didn't disappear".
 *
 * Controllers must call these functions AFTER the triggering DB
 * write has already succeeded (see booking.controller.js /
 * worker.controller.js / auth.controller.js) — never before, and
 * never as a substitute for the state-changing write itself.
 * ============================================================
 */

/**
 * Persists a Notification and emits it to a single room. `room`
 * defaults to the recipient's personal `user:<id>` room, but callers
 * that want the dedicated worker room pass ROOMS.worker(id) instead.
 *
 * The socket payload intentionally mirrors the persisted document
 * (type/title/message/notificationId/createdAt) merged with whatever
 * event-specific `data` was given, so a connected client can render a
 * toast/insert into its notification list from the socket event alone
 * — no extra round trip required. Offline clients get the same
 * information later from GET /notifications.
 */
export async function sendNotification({ recipientId, room, event, type, title, message, data = {} }) {
  // Nothing to address it to: skip cleanly instead of throwing on recipientId.toString().
  if (!recipientId && !room) {
    logger.warn("[notification] skipped: no recipient or room", { event, type });
    return null;
  }

  const notification = await Notification.create({
    recipient: recipientId,
    type,
    title,
    message,
    data,
  });

  const targetRoom = room || ROOMS.user(recipientId.toString());
  const payload = {
    ...data,
    notificationId: notification._id,
    type,
    title,
    message,
    isRead: false,
    createdAt: notification.createdAt,
  };

  // PHASE 13B-2A: the real-time emit itself is handed off to the
  // notification queue/worker (queueNotificationEmit() never throws
  // and never blocks — see queueService.js — so this stays a plain
  // await with no try/catch needed here, same as before this phase).
  await queueService.queueNotificationEmit({
    notificationId: notification._id.toString(),
    room: targetRoom,
    event,
    payload,
  });

  return notification;
}

/**
 * Notifies every admin who should hear about something in `city`,
 * plus every super_admin (who always sees everything). Re-reads
 * managedCities from the DB at call time — not from stale socket-room
 * membership — so an admin's scope is always current even if their
 * managedCities changed since they last connected.
 *
 * Used for worker:verification_required so an admin never receives a
 * worker notification from a city outside their managedCities.
 */
export async function notifyAdminsForCity({ city, event, type, title, message, data = {} }) {
  const eligibleAdmins = await User.find({
    isActive: true,
    $or: [{ role: "super_admin" }, { role: "admin", "adminProfile.managedCities": city }],
  }).select("_id");

  return Promise.all(
    eligibleAdmins.map((admin) =>
      sendNotification({
        recipientId: admin._id,
        room: ROOMS.user(admin._id.toString()),
        event,
        type,
        title,
        message,
        data,
      })
    )
  );
}

export default { sendNotification, notifyAdminsForCity };
