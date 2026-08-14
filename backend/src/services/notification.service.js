import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { getIO } from "../sockets/index.js";
import { ROOMS } from "../constants/socketEvents.js";

/**
 * ============================================================
 * NOTIFICATION SERVICE
 * ============================================================
 *
 * The single place booking/worker controllers go through to notify
 * someone. Every call here:
 *
 *   1. Saves a Notification document (durable — survives the
 *      recipient being offline).
 *   2. Emits the matching Socket.IO event to that recipient's room,
 *      IF they're currently connected (getIO() may be null if the
 *      server hasn't finished booting sockets yet, and the room may
 *      simply have no one in it — both are fine, both are silently
 *      skipped, since the DB row is what actually matters for
 *      "notification didn't disappear").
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
  const notification = await Notification.create({
    recipient: recipientId,
    type,
    title,
    message,
    data,
  });

  const io = getIO();
  if (io) {
    io.to(room || ROOMS.user(recipientId.toString())).emit(event, {
      ...data,
      notificationId: notification._id,
      type,
      title,
      message,
      isRead: false,
      createdAt: notification.createdAt,
    });
  }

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
