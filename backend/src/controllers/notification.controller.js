import mongoose from "mongoose";
import Notification from "../models/Notification.js";

// Also protect historical notifications written before address redaction.
const publicFields = "-data.address -data.phone";

/**
 * GET /api/v1/notifications
 * Authenticated — the caller's own notifications, newest first, paginated.
 * This is what a client calls on reconnect/app-load to pick up anything it
 * missed while offline (Socket.IO only reaches connected sockets; this
 * is the durable catch-up path).
 *
 * Query params:
 *   page       default 1
 *   limit      default 20, capped at 100
 *   unreadOnly "true" to filter to isRead: false only
 */
export async function listMyNotifications(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const unreadOnly = req.query.unreadOnly === "true";

    const filter = { recipient: req.user._id, ...(unreadOnly ? { isRead: false } : {}) };

    const [notifications, total] = await Promise.all([
      Notification.find(filter).select(publicFields)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/notifications/unread-count
 * Authenticated — a single, cheap countDocuments query. Deliberately
 * separate from listMyNotifications so the notification bell badge can
 * poll/refresh without ever pulling the full notification list.
 */
export async function getUnreadCount(req, res, next) {
  try {
    const unreadCount = await Notification.countDocuments({ recipient: req.user._id, isRead: false });
    res.status(200).json({ success: true, unreadCount });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/notifications/unread
 * Authenticated — just the caller's unread notifications.
 */
export async function listUnreadNotifications(req, res, next) {
  try {
    const notifications = await Notification.find({ recipient: req.user._id, isRead: false }).select(publicFields).sort({
      createdAt: -1,
    });

    res.status(200).json({ success: true, count: notifications.length, notifications });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/notifications/:id/read
 * Authenticated — marks one of the caller's OWN notifications as read.
 * Scoped by { _id, recipient: req.user._id } in a single query so a
 * user can never mark (or even discover the existence of) someone
 * else's notification — a mismatched id/recipient simply 404s, same
 * pattern as getBookingById in booking.controller.js.
 */
export async function markNotificationRead(req, res, next) {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid notification id" });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: id, recipient: req.user._id },
      { isRead: true, readAt: new Date() },
      { returnDocument: "after" }
    ).select(publicFields);

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    res.status(200).json({ success: true, notification });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/notifications/read-all
 * Authenticated — marks every one of the caller's unread notifications
 * as read in one update.
 */
export async function markAllNotificationsRead(req, res, next) {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { isRead: true, readAt: new Date() }
    );

    res.status(200).json({ success: true, modifiedCount: result.modifiedCount ?? result.nModified ?? 0 });
  } catch (error) {
    next(error);
  }
}
