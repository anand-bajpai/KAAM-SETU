import { useCallback, useEffect, useMemo, useState } from "react";
import { FiCamera, FiTrash2, FiVideo, FiX } from "react-icons/fi";
import * as bookingService from "../../../services/bookingService";
import * as workPostService from "../../../services/workPostService";
import { categoryLabel } from "../quickJobs/quickJob";
import {
  WORK_ACCEPT,
  WORK_CAPTION_MAX,
  checkWorkMedia,
  isVideoFile,
  readVideoSeconds,
} from "./workMedia";

const STATUS = {
  pending: { label: "Waiting for review", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Live", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Not approved", className: "bg-red-100 text-red-700" },
};

/**
 * "My work": post photos or a short video from a completed job. Posts go live
 * only after an admin approves them. Each completed job can have one post.
 */
function WorkerWorkSection() {
  const [jobs, setJobs] = useState({ loading: true, list: [] });
  const [posts, setPosts] = useState({ loading: true, list: [] });
  const [loadError, setLoadError] = useState("");

  const [bookingId, setBookingId] = useState("");
  const [caption, setCaption] = useState("");
  const [files, setFiles] = useState([]);
  const [videoSeconds, setVideoSeconds] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [deletingId, setDeletingId] = useState("");

  const load = useCallback(async () => {
    try {
      const [assigned, mine] = await Promise.all([
        bookingService.listAssignedBookings("completed"),
        workPostService.listMyWorkPosts(),
      ]);
      setJobs({ loading: false, list: assigned.bookings || [] });
      setPosts({ loading: false, list: mine.posts || [] });
      setLoadError("");
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load your work.");
      setJobs((j) => ({ ...j, loading: false }));
      setPosts((p) => ({ ...p, loading: false }));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // A completed job can be posted once, so offer only the ones without a post yet.
  const postedJobIds = useMemo(() => new Set(posts.list.map((p) => p.bookingId)), [posts.list]);
  const availableJobs = jobs.list.filter((b) => !postedJobIds.has(b._id));

  // Object URLs for previews are freed when the selection changes.
  const previews = useMemo(() => files.map((file) => ({ file, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  const onPick = async (event) => {
    const picked = Array.from(event.target.files || []);
    event.target.value = "";
    setError("");
    setNotice("");
    const seconds = picked.length === 1 && isVideoFile(picked[0]) ? await readVideoSeconds(picked[0]) : null;
    const problem = checkWorkMedia(picked, { videoSeconds: seconds });
    if (problem) {
      setError(problem);
      return;
    }
    setFiles(picked);
    setVideoSeconds(seconds);
  };

  const removeFile = (index) => {
    setFiles((list) => list.filter((_, i) => i !== index));
    setVideoSeconds(null);
  };

  const reset = () => {
    setBookingId("");
    setCaption("");
    setFiles([]);
    setVideoSeconds(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const job = availableJobs.find((b) => b._id === bookingId);
    if (!job) return setError("Choose a completed job to post about.");
    if (caption.trim().length > WORK_CAPTION_MAX) return setError(`Caption must be ${WORK_CAPTION_MAX} characters or fewer.`);
    const problem = checkWorkMedia(files, { videoSeconds });
    if (problem) return setError(problem);

    const body = new FormData();
    body.append("bookingId", job._id);
    body.append("category", job.category);
    body.append("caption", caption.trim());
    files.forEach((file) => body.append("media", file));

    setSubmitting(true);
    setProgress(0);
    try {
      await workPostService.createWorkPost(body, (e) => {
        if (e.total) setProgress(Math.round((e.loaded * 100) / e.total));
      });
      reset();
      setNotice("Sent for review. It goes live after an admin approves it.");
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || "Upload failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this post? Its photos or video are removed too.")) return;
    setDeletingId(id);
    try {
      await workPostService.deleteWorkPost(id);
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || "Could not delete the post.");
    } finally {
      setDeletingId("");
    }
  };

  const selectedJob = availableJobs.find((b) => b._id === bookingId);
  const isVideoPick = files.length === 1 && isVideoFile(files[0]);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-orange-100 bg-white p-4 shadow-sm">
        <h3 className="font-display text-base font-bold text-navy-800">Share your work</h3>
        <p className="mt-1 text-sm text-slate-500">
          Post photos or a short video (up to 60 seconds) from a job you completed. Customers see it on your profile and in the work feed.
        </p>

        {loadError && <p role="alert" className="mt-3 text-sm text-red-600">{loadError}</p>}

        {!jobs.loading && availableJobs.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
            Complete a job to post about it. Every completed job can have one post.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="work-job" className="mb-1.5 block text-sm font-medium text-slate-700">Completed job</label>
              <select
                id="work-job"
                value={bookingId}
                onChange={(e) => setBookingId(e.target.value)}
                disabled={jobs.loading || submitting}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">{jobs.loading ? "Loading jobs…" : "Choose a job"}</option>
                {availableJobs.map((b) => (
                  <option key={b._id} value={b._id}>
                    {categoryLabel(b.category)} · {b.city}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="work-caption" className="mb-1.5 block text-sm font-medium text-slate-700">
                Caption <span className="text-xs text-slate-400">({caption.length}/{WORK_CAPTION_MAX})</span>
              </label>
              <textarea
                id="work-caption"
                rows={3}
                maxLength={WORK_CAPTION_MAX}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                disabled={submitting}
                placeholder="What did you fix? e.g. Rewired a 3-bedroom flat"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-sm font-semibold text-navy-800 hover:border-orange-400">
                <FiCamera aria-hidden="true" /> Choose photos (up to 5) or one video
                <input
                  type="file"
                  multiple
                  accept={WORK_ACCEPT}
                  onChange={onPick}
                  disabled={submitting}
                  className="sr-only"
                />
              </label>
              <p className="mt-1.5 text-xs text-slate-500">Photos up to 8MB each. Video up to 40MB and 60 seconds, and it cannot be mixed with photos.</p>
            </div>

            {previews.length > 0 && (
              <ul className="grid grid-cols-3 gap-2" aria-label="Selected media">
                {previews.map((p, i) => (
                  <li key={p.url} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100">
                    {isVideoFile(p.file) ? (
                      <video src={p.url} muted playsInline className="h-full w-full object-cover" />
                    ) : (
                      <img src={p.url} alt="" className="h-full w-full object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => removeFile(i)}
                      aria-label="Remove"
                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white"
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {isVideoPick && videoSeconds != null && (
              <p className="text-xs text-slate-500">Video length: {Math.round(videoSeconds)}s</p>
            )}

            {submitting && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-orange-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
            )}

            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {notice && !error && <p role="status" className="text-sm text-emerald-700">{notice}</p>}

            <button
              type="submit"
              disabled={submitting || !selectedJob || files.length === 0}
              className="w-full rounded-xl bg-orange-500 py-3 font-display font-semibold text-white disabled:bg-slate-300"
            >
              {submitting ? `Uploading ${progress}%` : "Send for review"}
            </button>
          </form>
        )}
      </section>

      <section aria-label="My posts">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">My posts</h3>
        {posts.loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : posts.list.length === 0 ? (
          <p className="text-sm text-slate-400">No posts yet.</p>
        ) : (
          <ul className="space-y-3">
            {posts.list.map((post) => {
              const status = STATUS[post.status] || STATUS.pending;
              const first = post.media[0];
              return (
                <li key={post._id} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                    {first.kind === "video" ? (
                      <video src={first.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      <img src={first.url} alt="" className="h-full w-full object-cover" />
                    )}
                    {first.kind === "video" && (
                      <FiVideo className="absolute bottom-1 right-1 text-white drop-shadow" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-navy-800">{categoryLabel(post.category)}</p>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.className}`}>{status.label}</span>
                    </div>
                    {post.caption && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{post.caption}</p>}
                    {post.status === "rejected" && post.rejectionReason && (
                      <p className="mt-1 text-xs text-red-700">Reason: {post.rejectionReason}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(post._id)}
                      disabled={deletingId === post._id}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-600 disabled:opacity-50"
                    >
                      <FiTrash2 aria-hidden="true" /> {deletingId === post._id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export default WorkerWorkSection;
