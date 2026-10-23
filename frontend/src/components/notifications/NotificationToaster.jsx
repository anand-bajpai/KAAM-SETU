import { useEffect, useState } from "react";
import { useSocket } from "../../context/SocketContext";
import { ALL_NOTIFICATION_EVENTS } from "../../constants/socketEvents";

const AUTO_DISMISS_MS = 5000;

/**
 * Independent of NotificationBell/useNotifications on purpose — this
 * only renders transient UI (a popup that disappears on its own) and
 * never touches the persisted notification list or unread count, so
 * there's no risk of double-counting between the two. Both simply
 * listen to the same real-time events, each for its own display purpose.
 */
function NotificationToaster() {
  const { socket } = useSocket();
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    if (!socket) return undefined;

    const handleIncoming = (payload) => {
      // A quick job rings its own full-screen alert; a toast underneath would only cover its buttons.
      if (payload?.quickJob) return;
      const toastId = payload.notificationId || `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev, { id: toastId, title: payload.title, message: payload.message }]);

      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toastId));
      }, AUTO_DISMISS_MS);
    };

    ALL_NOTIFICATION_EVENTS.forEach((event) => socket.on(event, handleIncoming));
    return () => {
      ALL_NOTIFICATION_EVENTS.forEach((event) => socket.off(event, handleIncoming));
    };
  }, [socket]);

  const dismiss = (id) => setToasts((prev) => prev.filter((t) => t.id !== id));

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex w-80 flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          onClick={() => dismiss(t.id)}
          className="cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-lg transition hover:shadow-xl"
        >
          <p className="text-sm font-semibold text-slate-900">{t.title}</p>
          <p className="text-sm text-slate-600">{t.message}</p>
        </div>
      ))}
    </div>
  );
}

export default NotificationToaster;
