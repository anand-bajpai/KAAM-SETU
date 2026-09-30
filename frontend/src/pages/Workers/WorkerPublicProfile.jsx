import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import StarRating from "../../components/reviews/StarRating";
import ReviewList from "../../components/reviews/ReviewList";
import { useAuth } from "../../context/AuthContext";
import * as workerService from "../../services/workerService";

/**
 * Shareable, public profile page for one approved worker
 * (/workers/:workerId). Uses the same public endpoint and review list as
 * the search page's profile panel, so it exposes nothing extra: only
 * approved + active workers resolve, everything else is a 404.
 */
function WorkerPublicProfile() {
  const { workerId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setData(null);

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

  const worker = data?.worker;

  const handleBook = () => {
    if (!user || user.role !== "user") {
      navigate("/login");
      return;
    }
    navigate("/user/dashboard", {
      state: {
        presetWorkerId: worker.id,
        presetCategory: worker.categories?.[0],
        presetCity: worker.city,
      },
    });
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <Helmet>
        <title>{worker ? `${worker.name} — ${worker.city} | KaamSetu` : "Worker profile | KaamSetu"}</title>
      </Helmet>

      <Link to="/workers/search" className="text-sm text-slate-600 underline">
        ← Back to search
      </Link>

      {loading && <p className="mt-6 text-sm text-slate-500">Loading…</p>}
      {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

      {worker && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-6">
          <h1 className="text-2xl font-semibold text-slate-900">{worker.name}</h1>

          <div className="mt-2 flex flex-wrap gap-1">
            {(worker.categories || []).map((c) => (
              <span key={c} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs capitalize text-slate-600">
                {c}
              </span>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2 text-sm">
            <StarRating value={data.ratingSummary?.averageRating || 0} readOnly />
            <span className="text-slate-600">
              {data.ratingSummary?.averageRating ?? 0} ({data.ratingSummary?.reviewCount ?? 0} reviews)
            </span>
          </div>

          <p className="mt-2 text-sm text-slate-500">
            {worker.completedJobs ?? 0} jobs completed · {worker.city}
          </p>
          <p className="mt-1 text-sm">
            {worker.isAvailable ? (
              <span className="text-green-600">Available for new jobs</span>
            ) : (
              <span className="text-slate-400">Currently unavailable</span>
            )}
          </p>

          <button
            type="button"
            onClick={handleBook}
            disabled={!worker.isAvailable}
            className="mt-5 w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            Book this worker
          </button>

          <h2 className="mb-2 mt-8 text-sm font-semibold text-slate-900">Reviews</h2>
          <ReviewList workerId={workerId} pageSize={10} />
        </div>
      )}
    </div>
  );
}

export default WorkerPublicProfile;
