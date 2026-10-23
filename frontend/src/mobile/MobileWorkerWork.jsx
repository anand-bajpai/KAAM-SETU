import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { FiChevronLeft, FiChevronRight, FiVideo, FiX } from "react-icons/fi";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import * as workPostService from "../services/workPostService";
import { categoryLabel } from "../components/dashboard/quickJobs/quickJob";
import { useI18n } from "./i18n/useI18n";

/**
 * A worker's work as a customer sees it: a grid of finished jobs (photos and
 * short videos). Tap one to open it full screen and step through its media.
 * Only approved posts are returned by the server.
 */
function MobileWorkerWork() {
  const { workerId } = useParams();
  const { t } = useI18n();
  const [state, setState] = useState({ loading: true, error: false, worker: null, posts: [] });
  const [openIndex, setOpenIndex] = useState(null);

  useEffect(() => {
    let active = true;
    workPostService
      .listWorkerWorkPosts(workerId)
      .then((data) => {
        if (active) setState({ loading: false, error: false, worker: data.worker, posts: data.posts || [] });
      })
      .catch(() => {
        if (active) setState({ loading: false, error: true, worker: null, posts: [] });
      });
    return () => {
      active = false;
    };
  }, [workerId]);

  const { loading, error, worker, posts } = state;

  return (
    <MobileShell>
      <TopBar title={worker?.name || t("work.title")} fallback="/app" />

      <div className="flex-1 space-y-4 px-4 py-4">
        {loading && <p className="py-10 text-center text-sm text-slate-500">{t("common.loading")}</p>}

        {!loading && error && (
          <p className="rounded-2xl bg-white p-5 text-center text-sm text-slate-600 shadow-soft">{t("work.unavailable")}</p>
        )}

        {!loading && worker && (
          <section className="rounded-2xl bg-white p-4 shadow-soft">
            <p className="font-display text-lg font-bold text-navy-800">{worker.name}</p>
            <p className="mt-0.5 text-sm text-slate-500">{worker.city}</p>
            {worker.categories?.length > 0 && (
              <p className="mt-2 text-xs font-medium text-navy-700">
                {worker.categories.map((c) => categoryLabel(c)).join(" · ")}
              </p>
            )}
          </section>
        )}

        {!loading && !error && posts.length === 0 && (
          <p className="rounded-2xl bg-white p-5 text-center text-sm text-slate-500 shadow-soft">{t("work.empty")}</p>
        )}

        {posts.length > 0 && (
          <ul className="grid grid-cols-3 gap-1.5" aria-label={t("work.title")}>
            {posts.map((post, index) => {
              const first = post.media[0];
              return (
                <li key={post._id}>
                  <button
                    type="button"
                    onClick={() => setOpenIndex(index)}
                    aria-label={post.caption || categoryLabel(post.category)}
                    className="relative block aspect-square w-full overflow-hidden rounded-xl bg-slate-200"
                  >
                    {first.kind === "video" ? (
                      <video src={first.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      <img src={first.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                    {first.kind === "video" && (
                      <FiVideo className="absolute bottom-1.5 right-1.5 h-4 w-4 text-white drop-shadow" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {openIndex !== null && posts[openIndex] && (
        <PostViewer post={posts[openIndex]} onClose={() => setOpenIndex(null)} />
      )}
    </MobileShell>
  );
}

/** Full-screen view of one post: its photos or video, stepping with the arrows. */
function PostViewer({ post, onClose }) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const media = post.media[index];
  const count = post.media.length;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setIndex((i) => Math.min(count - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={categoryLabel(post.category)} className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <div className="flex items-center justify-between px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <p className="text-sm font-semibold">{categoryLabel(post.category)}</p>
        <button type="button" onClick={onClose} aria-label={t("work.close")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10">
          <FiX aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {media.kind === "video" ? (
          <video key={media.url} src={media.url} controls playsInline autoPlay muted className="max-h-full max-w-full" />
        ) : (
          <img key={media.url} src={media.url} alt={post.caption || ""} className="max-h-full max-w-full object-contain" />
        )}

        {index > 0 && (
          <button type="button" onClick={() => setIndex(index - 1)} aria-label={t("work.prev")} className="absolute left-2 flex h-10 w-10 items-center justify-center rounded-full bg-black/50">
            <FiChevronLeft aria-hidden="true" />
          </button>
        )}
        {index < count - 1 && (
          <button type="button" onClick={() => setIndex(index + 1)} aria-label={t("work.next")} className="absolute right-2 flex h-10 w-10 items-center justify-center rounded-full bg-black/50">
            <FiChevronRight aria-hidden="true" />
          </button>
        )}
      </div>

      {(post.caption || count > 1) && (
        <div className="px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
          {post.caption && <p className="text-sm text-white/90">{post.caption}</p>}
          {count > 1 && <p className="mt-1 text-xs text-white/60">{index + 1} / {count}</p>}
        </div>
      )}
    </div>
  );
}

export default MobileWorkerWork;
