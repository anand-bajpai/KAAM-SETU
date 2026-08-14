import StarRating from "../reviews/StarRating";

/**
 * PHASE 8 — a single worker's summary card, used by both the search
 * results grid and the smart-match list. Reuses StarRating from
 * Phase 7 rather than re-implementing star display.
 */
function WorkerCard({ worker, onViewProfile, onBook }) {
  const w = worker;

  return (
    <div className="flex flex-col justify-between rounded-lg border border-slate-200 p-4 transition hover:border-slate-400">
      <div>
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-slate-900">{w.name}</h3>
          {!w.isAvailable && (
            <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
              Unavailable
            </span>
          )}
        </div>

        <div className="mt-1 flex flex-wrap gap-1">
          {(w.categories || []).map((c) => (
            <span key={c} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
              {c}
            </span>
          ))}
        </div>

        <div className="mt-2 flex items-center gap-2 text-sm">
          <StarRating value={w.rating} readOnly size="sm" />
          <span className="text-slate-500">
            {w.rating?.toFixed ? w.rating.toFixed(1) : w.rating} ({w.reviewCount ?? 0})
          </span>
        </div>

        <p className="mt-1 text-sm text-slate-500">
          {w.completedJobs ?? 0} jobs done · {w.city}
          {typeof w.distanceKm === "number" && <> · {w.distanceKm} km away</>}
        </p>
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => onViewProfile?.(w)}
          className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
        >
          View Profile
        </button>
        {onBook && (
          <button
            type="button"
            onClick={() => onBook?.(w)}
            disabled={!w.isAvailable}
            className="flex-1 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            Book Worker
          </button>
        )}
      </div>
    </div>
  );
}

export default WorkerCard;
