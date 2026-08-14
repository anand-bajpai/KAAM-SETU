import { Router } from "express";
import { protect } from "../middleware/auth.js";
import {
  listMyNotifications,
  listUnreadNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
} from "../controllers/notification.controller.js";

const router = Router();

// Every route here is scoped to req.user (the authenticated caller) inside
// the controller — there is no route that takes a recipient/user id from
// the client. User A can never read or mutate User B's notifications.
// Static/specific paths are registered before "/:id/read" so they can
// never be shadowed by the param route.
router.get("/", protect, listMyNotifications);
router.get("/unread", protect, listUnreadNotifications);
router.get("/unread-count", protect, getUnreadCount);
router.patch("/read-all", protect, markAllNotificationsRead); // before "/:id/read" — not strictly needed here since paths differ, kept for readability
router.patch("/:id/read", protect, markNotificationRead);

export default router;
