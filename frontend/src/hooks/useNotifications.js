import { useCallback, useEffect, useState } from "react";
import { useSocket } from "../context/SocketContext";
import { useAuth } from "../context/AuthContext";
import * as notificationService from "../services/notificationService";
import { ALL_NOTIFICATION_EVENTS } from "../constants/socketEvents";

export const NOTIFICATIONS_CHANGED_EVENT = "kaamsetu:notifications-changed";

/**
 * One reusable hook backing the notification bell for every role (user,
 * worker, admin, super_admin) — the events differ per role only in which
 * rooms the backend put that socket in (see backend/src/sockets/index.js),
 * not in how the frontend consumes them.
 *
 * Handles the "offline user" case from the spec: notifications are always
 * fetched from the persisted GET /notifications list on mount AND again
 * on every socket "connect" (covers reconnect-after-disconnect), so
 * anything missed while disconnected still shows up — Socket.IO alone
 * would silently drop it.
 */
export function useNotifications() {
  const { socket } = useSocket();
  const { isAuthenticated } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      // Bell shows the first page (newest 20); the unread badge comes
      // from the dedicated countDocuments-backed endpoint instead of
      // counting the (now paginated) list, so the badge stays accurate
      // even once there are more than one page of notifications.
      const [{ notifications: list }, { unreadCount: count }] = await Promise.all([
        notificationService.listNotifications({ page: 1, limit: 20 }),
        notificationService.getUnreadCount(),
      ]);
      setNotifications(list || []);
      setUnreadCount(count ?? 0);
    } catch {
      // Best-effort — leave whatever's already rendered rather than
      // clearing the list out from under the user on a transient error.
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    load();
  }, [load]);

  // The full Notifications page dispatches this after it marks items read,
  // so the bell badge never drifts from the page.
  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, load);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, load);
  }, [load]);

  useEffect(() => {
    if (!socket) return undefined;

    // Every real-time event this project defines doubles as a
    // notification — insert it at the top and bump the unread count.
    // The payload already carries type/title/message/notificationId
    // (see backend/src/services/notification.service.js), so no extra
    // round trip is needed to render it immediately.
    const handleIncoming = (payload) => {
      setNotifications((prev) => {
        if (prev.some((n) => n._id === payload.notificationId)) return prev; // de-dupe
        return [
          {
            _id: payload.notificationId,
            type: payload.type,
            title: payload.title,
            message: payload.message,
            data: payload,
            isRead: false,
            createdAt: payload.createdAt,
          },
          ...prev,
        ];
      });
      setUnreadCount((prev) => prev + 1);
    };

    ALL_NOTIFICATION_EVENTS.forEach((event) => socket.on(event, handleIncoming));
    // Re-sync from the server on every (re)connect — catches anything
    // sent while this client was offline.
    socket.on("connect", load);

    return () => {
      ALL_NOTIFICATION_EVENTS.forEach((event) => socket.off(event, handleIncoming));
      socket.off("connect", load);
    };
  }, [socket, load]);

  const markAsRead = useCallback(async (id) => {
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await notificationService.markNotificationRead(id);
    } catch {
      // Ignore — next load() reconciles any drift.
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await notificationService.markAllNotificationsRead();
    } catch {
      // Ignore — next load() reconciles any drift.
    }
  }, []);

  return { notifications, unreadCount, loading, markAsRead, markAllAsRead, refresh: load };
}
