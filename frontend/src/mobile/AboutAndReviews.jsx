import { useEffect, useState } from "react";
import { FiInfo, FiStar } from "react-icons/fi";
import * as reviewService from "../services/reviewService";
import { useI18n } from "./i18n/useI18n";

const STAR_COUNT = 5;

/** Company summary and the latest customer reviews, shown on the profile screen. */
export default function AboutAndReviews() {
  const { t } = useI18n();
  const [state, setState] = useState({ status: "loading", reviews: [] });

  useEffect(() => {
    let cancelled = false;
    reviewService
      .getRecentReviews({ limit: 5 })
      .then((data) => {
        if (!cancelled) setState({ status: "ok", reviews: data?.reviews || [] });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error", reviews: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mt-4 space-y-4 px-4 pb-6">
      <section aria-labelledby="about-heading" className="rounded-2xl bg-white p-4 shadow-soft">
        <h2 id="about-heading" className="flex items-center gap-2 font-display text-base font-bold text-navy-800">
          <FiInfo className="h-4 w-4 text-orange-500" aria-hidden="true" />
          {t("about.title")}
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">{t("about.body")}</p>
      </section>

      <section aria-labelledby="reviews-heading" className="rounded-2xl bg-white p-4 shadow-soft">
        <h2 id="reviews-heading" className="font-display text-base font-bold text-navy-800">
          {t("reviews.title")}
        </h2>

        {state.status === "loading" && <div className="mt-3 h-16 animate-pulse rounded-xl bg-slate-200/70" />}
        {state.status === "error" && <p className="mt-3 text-sm text-slate-500">{t("reviews.unavailable")}</p>}
        {state.status === "ok" && state.reviews.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">{t("reviews.empty")}</p>
        )}

        {state.status === "ok" && state.reviews.length > 0 && (
          <ul className="mt-3 space-y-3">
            {state.reviews.map((r) => (
              <li key={r.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-navy-800">{r.customerName}</span>
                  <span className="flex items-center gap-0.5 text-amber-500" aria-label={`${r.rating} / ${STAR_COUNT}`}>
                    {Array.from({ length: STAR_COUNT }, (_, i) => (
                      <FiStar
                        key={i}
                        className="h-3.5 w-3.5"
                        fill={i < r.rating ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                    ))}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-5 text-slate-600">{r.comment}</p>
                {r.workerName && <p className="mt-1 text-xs text-slate-400">{r.workerName}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
