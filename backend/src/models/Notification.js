import mongoose from "mongoose";
import { NOTIFICATION_TYPE_VALUES } from "../constants/socketEvents.js";

/**
 * ============================================================
 * NOTIFICATION MODEL
 * ============================================================
 *
 * Every real-time event KaamSetu sends to a user is persisted here
 * FIRST, then (if the recipient is currently connected) mirrored out
 * over Socket.IO. This is what makes notifications survive a user
 * being offline: Socket.IO alone only reaches connected sockets, so
 * the database row is the durable copy — the socket emit is just the
 * live nudge on top of it.
 *
 * `recipient` always references a User document, regardless of that
 * user's role — a worker is a User with role "worker", so worker-
 * targeted notifications (worker:approved, etc.) use the exact same
 * shape as user-targeted ones (booking:accepted, etc.).
 * ============================================================
 */

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    type: {
      type: String,
      enum: NOTIFICATION_TYPE_VALUES,
      required: true,
      index: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    message: {
      type: String,
      required: true,
      trim: true,
    },

    /**
     * Small, non-sensitive payload relevant to the event — e.g.
     * { bookingId, category, city } for a booking notification, or
     * { workerId, status } for a verification notification. Never
     * store passwords, tokens, or full profile documents here.
     */
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },

    readAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Powers "GET /notifications" (newest first) and "GET /notifications/unread"
// for a given recipient without a full collection scan.
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, isRead: 1 });

export default mongoose.model("Notification", notificationSchema);
