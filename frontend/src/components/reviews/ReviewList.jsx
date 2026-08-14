import { useEffect, useState } from "react";
import StarRating from "./StarRating";
import * as reviewService from "../../services/reviewService";

function formatDate(dateStr) {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/**
 * Paginated review list for a worker's public reviews — never fetches
 * everything at once (backend caps at 50/page). Reused for both a
 * worker viewing their own reviews and a customer browsing a worker's
 * profile before booking; identical shape either way.
 */
function ReviewList({ workerId, pageSize = 10 }) {
  const [reviews, setReviews] = useState([]);
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    reviewService
      .getWorkerReviews(workerId, { page, limit: pageSize, sort })
      .then(({ reviews: list, pagination: p }) => {
        if (cancelled) return;
        setReviews(list || []);
        setPagination(p || null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.data?.message || "Could not load reviews.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [workerId, page, sort, pageSize]);

  const changeSort = (next) => {
    setSort(next);
    setPage(1);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-slate-500">{pagination?.total ?? 0} review{pagination?.total === 1 ? "" : "s"}</p>
        <select
          value={sort}
          onChange={(e) => changeSort(e.target.value)}
          className="rounded-lg border border-slate-300 px-2 py-1 text-sm outline-none focus:border-slate-500"
        >
          <option value="newest">Newest</option>
          <option value="highest">Highest rated</option>
          <option value="lowest">Lowest rated</option>
        </select>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading reviews…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && reviews.length === 0 && (
        <p className="text-sm text-slate-400">No reviews yet.</p>
      )}

      {!loading && !error && reviews.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {reviews.map((r) => (
            <li key={r._id} className="py-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-900">{r.user?.name || "Customer"}</p>
                <StarRating value={r.rating} readOnly size="sm" />
              </div>
              {r.comment && <p className="mt-1 text-sm text-slate-600">{r.comment}</p>}
              <p className="mt-1 text-xs text-slate-400">{formatDate(r.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-slate-400">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

export default ReviewList;
