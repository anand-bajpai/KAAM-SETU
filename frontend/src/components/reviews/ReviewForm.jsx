import { useState } from "react";
import StarRating from "./StarRating";
import * as reviewService from "../../services/reviewService";
import { useI18n } from "../../mobile/i18n/useI18n";

/**
 * Reusable submit form for "rate this worker" flows. Backend remains
 * the source of truth for eligibility (completed booking, not already
 * reviewed, ownership) — this form just posts and surfaces whatever
 * error the API returns (409 already-reviewed, 400 bad state, etc.).
 */
function ReviewForm({ bookingId, onSubmitted }) {
  const { t } = useI18n();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const { review } = await reviewService.createReview({ bookingId, rating, comment });
      onSubmitted?.(review);
    } catch (err) {
      setError(err?.response?.data?.message || t("review.failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
      <div className="flex items-center gap-2">
        <label className="text-sm text-slate-600">{t("review.howWas")}</label>
        <StarRating value={rating} onChange={setRating} size="lg" />
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={t("review.comment")}
        rows={2}
        maxLength={1000}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={submitting}
        className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
      >
        {submitting ? t("review.submitting") : t("review.submit")}
      </button>
    </form>
  );
}

export default ReviewForm;
