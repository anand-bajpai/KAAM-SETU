import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import StarRating from "../reviews/StarRating";
import ReviewList from "../reviews/ReviewList";
import * as workerService from "../../services/workerService";

/**
 * PHASE 8 — full worker profile: categories, city, rating, completed
 * jobs, availability, plus Phase 7's review list (reused as-is, not
 * duplicated). Rendered as an inline panel/overlay by WorkerSearch.
 */
function WorkerProfilePanel({ workerId, onClose, onBook }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    workerService
      .getWorkerProfile(workerId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.message || "Could not load this worker's profile.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [workerId]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 pt-16">
      <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Worker profile</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {loading && <p className="text-sm text-slate-500">Loading…</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}

        {!loading && !error && data && (
          <>
            <div className="mb-4">
              <h3 className="text-xl font-semibold text-slate-900">{data.worker.name}</h3>
              <div className="mt-1 flex flex-wrap gap-1">
                {(data.worker.categories || []).map((c) => (
                  <span key={c} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {c}
                  </span>
                ))}
              </div>

              <div className="mt-2 flex items-center gap-2 text-sm">
                <StarRating value={data.ratingSummary?.averageRating || 0} readOnly />
                <span className="text-slate-600">
                  {data.ratingSummary?.averageRating ?? 0} ({data.ratingSummary?.reviewCount ?? 0} reviews)
                </span>
              </div>

              <p className="mt-2 text-sm text-slate-500">
                {data.worker.completedJobs ?? 0} jobs completed · {data.worker.city}
              </p>
              <p className="mt-1 text-sm">
                {data.worker.isAvailable ? (
                  <span className="text-green-600">Available for new jobs</span>
                ) : (
                  <span className="text-slate-400">Currently unavailable</span>
                )}
              </p>

              {onBook && (
                <button
                  type="button"
                  onClick={() => onBook(data.worker)}
                  disabled={!data.worker.isAvailable}
                  className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  Book this worker
                </button>
              )}
            </div>

            <Link to={`/workers/${workerId}`} className="mt-4 inline-block text-sm font-medium text-slate-700 underline">
              Open full profile page
            </Link>

            <h4 className="mb-2 mt-6 text-sm font-semibold text-slate-900">Reviews</h4>
            <ReviewList workerId={workerId} pageSize={5} />
          </>
        )}
      </div>
    </div>
  );
}

export default WorkerProfilePanel;
