import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiChevronRight, FiMapPin, FiVideo } from "react-icons/fi";
import MobileShell from "./MobileShell";
import * as workPostService from "../services/workPostService";
import { useUserLocation } from "../context/LocationContext";
import { bookingRouteState } from "./catalog/serviceCatalog";
import { categoryLabel } from "../components/dashboard/quickJobs/quickJob";
import { useI18n } from "./i18n/useI18n";
import { cn } from "../utils/cn";

const PAGE_SIZE = 10;

/**
 * Customer work feed, the "Work" tab in the bottom bar.
 * A vertical list of finished jobs, newest first, in the style of a photo feed.
 * Each post shows the worker's name, the city and service, and its photos or
 * video. The customer can open the worker's profile or book the same service.
 * Only approved posts from approved, active workers come back from the server.
 */
function MobileWorkFeed() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { location } = useUserLocation();
  const myCity = location?.city || "";

  // Starts on the customer's own city when it is known; "All cities" widens it.
  const [cityOnly, setCityOnly] = useState(true);
  const city = cityOnly && myCity ? myCity : "";

  // Feed state remembers which city it was loaded for, so a switch never shows old posts.
  const [feed, setFeed] = useState({ city: null, status: "loading", posts: [], nextCursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const current = feed.city === city ? feed : { city, status: "loading", posts: [], nextCursor: null };

  useEffect(() => {
    let active = true;
    workPostService
      .listWorkPostFeed({ city, limit: PAGE_SIZE })
      .then((data) => {
        if (active) setFeed({ city, status: "ready", posts: data.posts || [], nextCursor: data.nextCursor || null });
      })
      .catch(() => {
        if (active) setFeed({ city, status: "error", posts: [], nextCursor: null });
      });
    return () => {
      active = false;
    };
  }, [city]);

  const loadMore = async () => {
    if (!current.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await workPostService.listWorkPostFeed({ city, before: current.nextCursor, limit: PAGE_SIZE });
      setFeed((f) =>
        f.city === city
          ? { ...f, posts: [...f.posts, ...(data.posts || [])], nextCursor: data.nextCursor || null }
          : f
      );
    } catch {
      // Keep what is already on screen. The button stays, so the customer can try again.
    } finally {
      setLoadingMore(false);
    }
  };

  const { status, posts, nextCursor } = current;

  return (
    <MobileShell nav bg="bg-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <h1 className="font-display text-lg font-bold text-navy-800">{t("feed.title")}</h1>
      </header>

      <div className="flex-1 space-y-4 px-4 py-4">
        {myCity && (
          <div role="group" aria-label={t("feed.filter")} className="flex gap-2">
            <FilterChip active={cityOnly} onClick={() => setCityOnly(true)} label={t("feed.myCity", { city: myCity })} />
            <FilterChip active={!cityOnly} onClick={() => setCityOnly(false)} label={t("feed.allCities")} />
          </div>
        )}

        {status === "loading" && <p className="py-10 text-center text-sm text-slate-500">{t("common.loading")}</p>}

        {status === "error" && (
          <p className="rounded-2xl bg-white p-5 text-center text-sm text-slate-600 shadow-soft">{t("feed.error")}</p>
        )}

        {status === "ready" && posts.length === 0 && (
          <p className="rounded-2xl bg-white p-5 text-center text-sm text-slate-500 shadow-soft">{t("feed.empty")}</p>
        )}

        {posts.map((post) => (
          <PostCard
            key={post._id}
            post={post}
            onOpenProfile={() => navigate(`/app/workers/${post.worker._id}`)}
            onBook={() => navigate("/app/book", { state: bookingRouteState({ categorySlug: post.category, city: post.city }) })}
          />
        ))}

        {status === "ready" && nextCursor && (
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="w-full rounded-xl border border-slate-300 bg-white py-3 text-sm font-semibold text-navy-800 disabled:opacity-60"
          >
            {loadingMore ? t("feed.loadingMore") : t("feed.loadMore")}
          </button>
        )}
      </div>
    </MobileShell>
  );
}

function FilterChip({ active, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
        active ? "border-navy-800 bg-navy-800 text-white" : "border-slate-300 bg-white text-slate-600"
      )}
    >
      {label}
    </button>
  );
}

/** One post in the feed: who did it, where, the photos or video, and a way to book. */
function PostCard({ post, onOpenProfile, onBook }) {
  const { t } = useI18n();
  const name = post.worker?.name || "";
  const place = [post.city || post.worker?.city, categoryLabel(post.category)].filter(Boolean).join(" · ");

  return (
    <article className="overflow-hidden rounded-2xl bg-white shadow-soft">
      <header className="flex items-center gap-3 px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-800 font-display text-sm font-bold text-white">
          {name.trim()[0]?.toUpperCase() || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-navy-800">{name}</p>
          <p className="flex min-w-0 items-center gap-1 text-xs text-slate-500">
            <FiMapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label={`${t("feed.viewProfile")}: ${name}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-navy-800"
        >
          <FiChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <MediaStrip media={post.media} caption={post.caption} />

      <div className="px-4 pb-4 pt-3">
        {post.caption && <p className="text-sm leading-5 text-slate-700">{post.caption}</p>}
        <button
          type="button"
          onClick={onBook}
          className="mt-3 w-full rounded-xl bg-orange-500 py-2.5 text-sm font-semibold text-white transition active:scale-[0.99]"
        >
          {t("feed.book")}
        </button>
      </div>
    </article>
  );
}

/** Photos and video swipe sideways, one per screen width, like a photo carousel. */
function MediaStrip({ media, caption }) {
  return (
    <div className="flex snap-x snap-mandatory overflow-x-auto bg-slate-900 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {media.map((item, index) => (
        <div key={item.url} className="relative aspect-[4/5] w-full shrink-0 snap-center">
          {item.kind === "video" ? (
            <video src={item.url} controls playsInline preload="metadata" className="h-full w-full object-contain" />
          ) : (
            <img src={item.url} alt={caption || ""} loading="lazy" className="h-full w-full object-cover" />
          )}
          {media.length > 1 && (
            <span className="pointer-events-none absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
              {item.kind === "video" && <FiVideo className="h-3 w-3" aria-hidden="true" />}
              {index + 1}/{media.length}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export default MobileWorkFeed;
