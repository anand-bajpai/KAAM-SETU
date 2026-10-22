import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FiStar, FiMapPin, FiRefreshCw, FiArrowLeft } from "react-icons/fi";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import ServiceImage from "./components/ServiceImage";
import { useLocalizedCategories } from "./catalog/useLocalizedCategories";
import { useI18n } from "./i18n/useI18n";
import { plural } from "./i18n/i18n.js";
import { useServiceCatalog } from "./catalog/useServiceCatalog";
import { useUserLocation } from "../context/LocationContext";
import * as workerService from "../services/workerService";
import {
  buildCategoryItems,
  priceLabel,
  serviceCountLabel,
  servicePriceLabel,
  bookingRouteState,
} from "./catalog/serviceCatalog";

/**
 * Detail screen for one category. Shows the active services in it, the pros
 * available in the customer's city (real ratings and completed jobs from the
 * public worker list), and a sticky Book button.
 */
function MobileServiceDetail() {
  const { categorySlug } = useParams();
  const navigate = useNavigate();
  const { location } = useUserLocation();
  const categories = useLocalizedCategories();
  const { t } = useI18n();
  const catalog = useServiceCatalog();
  const city = location?.city || "";

  const item = useMemo(
    () => buildCategoryItems(categories, catalog.services).find((i) => i.slug === categorySlug) || null,
    [categories, catalog.services, categorySlug]
  );

  const [pros, setPros] = useState({ status: "idle", list: [] });
  const [prosReload, setProsReload] = useState(0);

  useEffect(() => {
    if (!categorySlug || !city) return undefined;
    let cancelled = false;
    setPros((p) => ({ status: "loading", list: p.list }));
    workerService
      .searchWorkers({ category: categorySlug, city, limit: 5 })
      .then(({ workers }) => !cancelled && setPros({ status: "ready", list: workers || [] }))
      .catch(() => !cancelled && setPros({ status: "error", list: [] }));
    return () => {
      cancelled = true;
    };
  }, [categorySlug, city, prosReload]);

  const goBack = () => {
    if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate("/app/services", { replace: true });
  };

  const book = (serviceName = "") =>
    navigate("/app/book", { state: bookingRouteState({ categorySlug, serviceName, city }) });

  if (!item) {
    if (catalog.status === "loading" || categories.length === 0) {
      return (
        <MobileShell>
          <TopBar title={t("detail.title")} fallback="/app/services" />
          <p className="py-16 text-center text-sm text-slate-500" role="status">{t("common.loading")}</p>
        </MobileShell>
      );
    }
    return (
      <MobileShell>
        <TopBar title={t("detail.notFound")} fallback="/app/services" />
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <p className="text-sm text-slate-600">{t("detail.unavailable")}</p>
          <button
            type="button"
            onClick={() => navigate("/app/services", { replace: true })}
            className="mt-5 rounded-full bg-orange-500 px-6 py-2.5 text-sm font-semibold text-white"
          >
            {t("detail.browse")}
          </button>
        </div>
      </MobileShell>
    );
  }

  return (
    <MobileShell>
      <div className="flex-1 space-y-8 pb-40">
        {/* Full-bleed hero with a floating back button, as in the reference. */}
        <div className="relative">
          <ServiceImage size="hero" slug={item.slug} />
          <button
            type="button"
            onClick={goBack}
            aria-label={t("common.back")}
            className="absolute left-4 top-[calc(0.75rem+env(safe-area-inset-top))] flex h-10 w-10 items-center justify-center rounded-full bg-white text-navy-800 shadow-soft"
          >
            <FiArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-8 px-4">

        <section>
          <h1 className="font-display text-2xl font-bold leading-8 text-navy-800">{item.name}</h1>
          <p className="mt-1 text-sm text-slate-500">{serviceCountLabel(item)}</p>
          <p className="mt-3 font-display text-base font-semibold text-navy-800">{priceLabel(item)}</p>
          <p className="mt-1 text-xs text-slate-500">
            {t("detail.finalPrice")}
          </p>
        </section>

        {/* Services listed under this category */}
        <section aria-labelledby="detail-services">
          <h2 id="detail-services" className="mb-4 font-display text-xl font-bold text-navy-800">
            {t("detail.servicesIn", { name: item.name })}
          </h2>
          {item.services.length > 0 ? (
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {item.services.map((s) => (
                <li key={s.id} className="flex items-start justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <p className="font-medium text-navy-800">{s.name}</p>
                    {s.description && <p className="mt-0.5 line-clamp-3 text-sm text-slate-600">{s.description}</p>}
                    <p className="mt-1 text-xs font-medium text-navy-800">{servicePriceLabel(s)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => book(s.name)}
                    className="shrink-0 rounded-full border border-orange-500 px-4 py-1.5 text-sm font-semibold text-orange-600 hover:bg-orange-50"
                  >
                    {t("detail.book")}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              {t("detail.noSpecific", { name: item.name })}
            </p>
          )}
        </section>

        {/* Pros near the customer */}
        <section aria-labelledby="detail-pros">
          <h2 id="detail-pros" className="mb-4 font-display text-xl font-bold text-navy-800">
            {city ? t("detail.prosIn", { city }) : t("detail.prosNear")}
          </h2>
          <ProsList city={city} pros={pros} onRetry={() => setProsReload((n) => n + 1)} />
        </section>

        <section className="rounded-2xl bg-slate-50 p-4">
          <h2 className="font-display text-sm font-bold text-navy-800">{t("detail.paymentTitle")}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{t("detail.paymentNote")}</p>
        </section>
        </div>
      </div>

      {/* Sticky booking action, clear of the home-indicator area. */}
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[430px] border-t border-slate-200 bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
        <button
          type="button"
          onClick={() => book()}
          className="w-full rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow transition active:scale-[0.99]"
        >
          {t("detail.bookName", { name: item.name })}
        </button>
      </div>
    </MobileShell>
  );
}

function ProsList({ city, pros, onRetry }) {
  const { t } = useI18n();
  if (!city) {
    return (
      <p className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        <FiMapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
        {t("detail.chooseLocation")}
      </p>
    );
  }
  if (pros.status === "loading") {
    return (
      <div className="space-y-2" aria-busy="true">
        {[0, 1].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-200/70" />
        ))}
      </div>
    );
  }
  if (pros.status === "error") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <span>{t("detail.prosFailed")}</span>
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-semibold underline">
          <FiRefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> {t("common.retry")}
        </button>
      </div>
    );
  }
  if (pros.list.length === 0) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        {t("detail.noPros")}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      {pros.list.map((w) => (
        <li key={w.id || w._id} className="flex items-center gap-3 px-4 py-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy-50 font-display text-sm font-bold text-navy-800">
            {w.name?.trim()?.[0]?.toUpperCase() || "P"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-navy-800">{w.name}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
              {w.reviewCount > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-navy-800">
                  <FiStar className="h-3.5 w-3.5 fill-orange-400 text-orange-400" aria-hidden="true" />
                  {Number(w.rating).toFixed(1)} ({plural(t, "review", w.reviewCount)})
                </span>
              ) : (
                <span>{t("detail.newOnKaamSetu")}</span>
              )}
              <span>· {plural(t, "jobs", w.completedJobs || 0)}</span>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default MobileServiceDetail;
