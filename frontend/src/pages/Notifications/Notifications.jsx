import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import * as notificationService from "../../services/notificationService";
import { NOTIFICATIONS_CHANGED_EVENT } from "../../hooks/useNotifications";

const PAGE_SIZE = 20;

function formatWhen(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Full notification history (the bell only shows the newest 20).
 * Reads the same persisted GET /notifications endpoint the bell uses, with
 * pagination and an "unread only" filter. Marking items read notifies the
 * bell through a window event so the badge stays in sync.
 */
function Notifications() {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (targetPage, replace) => {
      setLoading(true);
      setError("");
      try {
        const { notifications, pagination } = await notificationService.listNotifications({
          page: targetPage,
          limit: PAGE_SIZE,
          unreadOnly,
        });
        setItems((prev) => (replace ? notifications || [] : [...prev, ...(notifications || [])]));
        setTotalPages(pagination?.totalPages || 1);
        setPage(targetPage);
      } catch (err) {
        setError(err?.response?.data?.message || "Could not load notifications.");
      } finally {
        setLoading(false);
      }
    },
    [unreadOnly]
  );

  useEffect(() => {
    load(1, true);
  }, [load]);

  const notifyBell = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));

  const handleRead = async (id) => {
    setItems((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    try {
      await notificationService.markNotificationRead(id);
      notifyBell();
    } catch {
      // Reconciled on the next load.
    }
  };

  const handleReadAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await notificationService.markAllNotificationsRead();
      notifyBell();
    } catch {
      setError("Could not mark all as read. Please try again.");
    }
  };

  const hasUnread = items.some((n) => !n.isRead);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <Helmet>
        <title>Notifications | KaamSetu</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">Notifications</h1>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
            />
            Unread only
          </label>
          {hasUnread && (
            <button
              type="button"
              onClick={handleReadAll}
              className="text-sm font-medium text-slate-700 underline"
            >
              Mark all as read
            </button>
          )}
        </div>
      </div>

      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

      {!loading && items.length === 0 && !error && (
        <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          {unreadOnly ? "No unread notifications." : "You have no notifications yet."}
        </p>
      )}

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
        {items.map((n) => (
          <li key={n._id}>
            <button
              type="button"
              onClick={() => !n.isRead && handleRead(n._id)}
              className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 ${
                n.isRead ? "bg-white" : "bg-slate-50"
              }`}
            >
              <span
                className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${
                  n.isRead ? "bg-transparent" : "bg-blue-600"
                }`}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-900">{n.title}</span>
                <span className="block text-sm text-slate-600">{n.message}</span>
                <span className="mt-1 block text-xs text-slate-400">{formatWhen(n.createdAt)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {loading && <p className="mt-4 text-center text-sm text-slate-500">Loading…</p>}

      {!loading && page < totalPages && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => load(page + 1, false)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            Load more
          </button>
        </div>
      )}

      <p className="mt-8 text-sm">
        <Link to="/" className="font-medium text-slate-900 underline">
          Back to home
        </Link>
      </p>
    </div>
  );
}

export default Notifications;
