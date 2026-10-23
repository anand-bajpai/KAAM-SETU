import { useCallback, useEffect, useState } from "react";
import { FiCamera, FiCheck, FiVideo, FiX, FiAlertCircle, FiCalendar, FiGrid, FiLayers, FiPieChart, FiUsers } from "react-icons/fi";
import AdminPanelLayout from "../../layouts/AdminPanelLayout";
import { Panel } from "../../components/dashboard/ui";
import * as workPostService from "../../services/workPostService";
import { categoryLabel } from "../../components/dashboard/quickJobs/quickJob";

/**
 * Admin review queue for work posts. Shows only posts from the admin's managed
 * cities (the server enforces it). Approve publishes a post. Reject needs a reason.
 */
function AdminWorkPostsPanel() {
  const [state, setState] = useState({ loading: true, error: "", posts: [] });
  const [busyId, setBusyId] = useState("");
  const [rejectingId, setRejectingId] = useState("");
  const [reason, setReason] = useState("");
  const [rowError, setRowError] = useState({});

  const load = useCallback(async () => {
    try {
      const { posts } = await workPostService.listPendingWorkPosts();
      setState({ loading: false, error: "", posts: posts || [] });
    } catch (err) {
      setState({ loading: false, error: err?.response?.data?.message || "Could not load the queue.", posts: [] });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (id) => {
    setBusyId(id);
    setRowError((e) => ({ ...e, [id]: "" }));
    try {
      await workPostService.approveWorkPost(id);
      await load();
    } catch (err) {
      setRowError((e) => ({ ...e, [id]: err?.response?.data?.message || "Could not approve." }));
    } finally {
      setBusyId("");
    }
  };

  const reject = async (id) => {
    if (reason.trim().length < 3) {
      setRowError((e) => ({ ...e, [id]: "Give a short reason so the worker knows what to fix." }));
      return;
    }
    setBusyId(id);
    try {
      await workPostService.rejectWorkPost(id, reason.trim());
      setRejectingId("");
      setReason("");
      await load();
    } catch (err) {
      setRowError((e) => ({ ...e, [id]: err?.response?.data?.message || "Could not reject." }));
    } finally {
      setBusyId("");
    }
  };

  return (
    <Panel>
      {state.loading && <p className="py-6 text-sm text-slate-500">Loading…</p>}
      {state.error && <p role="alert" className="py-6 text-sm text-red-600">{state.error}</p>}
      {!state.loading && !state.error && state.posts.length === 0 && (
        <p className="py-6 text-sm text-slate-500">Nothing waiting for review in your cities.</p>
      )}

      <ul className="space-y-4">
        {state.posts.map((post) => (
          <li key={post._id} className="rounded-2xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-navy-800">
                {categoryLabel(post.category)} · {post.city}
              </p>
              <p className="text-xs text-slate-500">
                {post.worker?.name || "Worker"} · {new Date(post.createdAt).toLocaleDateString("en-IN")}
              </p>
            </div>
            {post.caption && <p className="mt-1 text-sm text-slate-700">{post.caption}</p>}

            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {post.media.map((m) => (
                <a key={m.url} href={m.url} target="_blank" rel="noopener noreferrer" className="relative aspect-square overflow-hidden rounded-lg bg-slate-100">
                  {m.kind === "video" ? (
                    <>
                      <video src={m.url} muted preload="metadata" className="h-full w-full object-cover" />
                      <FiVideo className="absolute bottom-1 right-1 text-white drop-shadow" aria-hidden="true" />
                    </>
                  ) : (
                    <img src={m.url} alt="" className="h-full w-full object-cover" />
                  )}
                </a>
              ))}
            </div>

            {rowError[post._id] && <p role="alert" className="mt-2 text-sm text-red-600">{rowError[post._id]}</p>}

            {rejectingId === post._id ? (
              <div className="mt-3 space-y-2">
                <textarea
                  rows={2}
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Why it can't go live, e.g. the photo doesn't show the finished work"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => reject(post._id)}
                    disabled={busyId === post._id}
                    className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Confirm reject
                  </button>
                  <button type="button" onClick={() => { setRejectingId(""); setReason(""); }} className="rounded-xl border border-slate-300 px-4 py-2 text-sm">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => approve(post._id)}
                  disabled={busyId === post._id}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <FiCheck aria-hidden="true" /> Approve
                </button>
                <button
                  type="button"
                  onClick={() => setRejectingId(post._id)}
                  disabled={busyId === post._id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50"
                >
                  <FiX aria-hidden="true" /> Reject
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Standalone admin page, same sidebar as the admin dashboard. */
function AdminWorkPosts() {
  // The queue comes first: the layout opens its first section by default.
  const sections = [
    {
      id: "work-posts",
      label: "Work posts",
      icon: FiCamera,
      description: "Review worker photos and videos before they go live.",
      render: () => <AdminWorkPostsPanel />,
    },
    { id: "overview", label: "Overview", icon: FiGrid, to: "/admin/dashboard" },
    { id: "bookings", label: "Bookings", icon: FiCalendar, to: "/admin/dashboard#bookings" },
    { id: "workers", label: "Workers", icon: FiUsers, to: "/admin/dashboard#workers" },
    { id: "complaints", label: "Complaints", icon: FiAlertCircle, to: "/admin/complaints" },
    { id: "financial", label: "Finance", icon: FiPieChart, to: "/admin/dashboard#financial" },
    { id: "services", label: "Services", icon: FiLayers, to: "/admin/dashboard#services" },
  ];
  return <AdminPanelLayout sections={sections} />;
}

export default AdminWorkPosts;
