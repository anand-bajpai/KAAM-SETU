import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiUser, FiMapPin, FiChevronDown, FiShield, FiClock, FiMessageCircle, FiRefreshCw, FiSearch, FiZap, FiCalendar, FiCheckCircle } from "react-icons/fi";
import MobileShell from "./MobileShell";
import LocationSheet from "./LocationSheet";
import SearchField from "./components/SearchField";
import { CategoryGrid } from "./components/CategoryShortcut";
import ServiceSection, { ServiceSectionSkeleton, SectionDivider } from "./components/ServiceSection";
import ServiceRow from "./components/ServiceRow";
import { useAuth } from "../context/AuthContext";
import { useUserLocation } from "../context/LocationContext";
import { useLocalizedCategories } from "./catalog/useLocalizedCategories";
import { useServiceCatalog } from "./catalog/useServiceCatalog";
import { useI18n } from "./i18n/useI18n";
import LanguageToggle from "./i18n/LanguageToggle";
import { businessNow } from "./booking/bookingSteps";
import {
  buildCategoryItems,
  buildSections,
  searchCatalog,
  priceLabel,
  servicePriceLabel,
  serviceCountLabel,
  bookingRouteState,
} from "./catalog/serviceCatalog";

/**
 * Customer home. Everything shown is derived from real categories and active
 * services. There are no promotional banners, sponsored items or invented
 * prices, ratings or availability.
 *
 * Location is never requested on load. GPS is only requested when the customer
 * taps "Use current location" in the location sheet, and manual entry is always available.
 */
function MobileHome() {
  const { user } = useAuth();
  const { location, status } = useUserLocation();
  const { t } = useI18n();
  const navigate = useNavigate();
  const categories = useLocalizedCategories();
  const catalog = useServiceCatalog();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState("");

  const items = useMemo(() => buildCategoryItems(categories, catalog.services), [categories, catalog.services]);
  const sections = useMemo(() => buildSections(items, t), [items, t]);
  const results = useMemo(() => searchCatalog(query, items, catalog.services), [query, items, catalog.services]);

  const city = location?.city || "";
  const openBooking = (state) => navigate("/app/book", { state });
  const addCategory = (item) => openBooking(bookingRouteState({ categorySlug: item.slug, city }));
  // "Get instant service" asks for today; the pro confirms the visit, so nothing here promises an arrival time.
  const requestToday = () => openBooking({ presetDate: businessNow().date, presetCity: city });
  const scheduleLater = () => openBooking({ presetCity: city });

  const locationTitle = location
    ? location.area || location.city || t("location.title")
    : status === "detecting"
      ? t("home.locationFinding")
      : t("home.locationSet");
  const locationSub = location && location.city && location.city !== location.area ? location.city : "";

  const initial = user?.name?.trim()?.[0]?.toUpperCase();
  const pricesFailed = catalog.status === "error";

  return (
    <MobileShell nav bg="bg-white">
      <header className="sticky top-0 z-30 bg-gradient-to-br from-navy-800 via-navy-700 to-navy-600 px-4 pb-4 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white shadow-card">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="flex min-w-0 flex-1 items-start gap-2 text-left"
            aria-label={t("home.changeLocationAria")}
          >
            <FiMapPin className="mt-1 h-5 w-5 shrink-0 text-orange-300" aria-hidden="true" />
            <span className="min-w-0">
              <span className="flex items-center gap-1 font-display text-base font-bold leading-6">
                <span className="truncate">{locationTitle}</span>
              </span>
              <span className="flex items-center gap-1 text-xs text-navy-200">
                <span className="truncate">{locationSub || (location ? t("home.locationChange") : t("home.locationTap"))}</span>
                <FiChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </span>
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <LanguageToggle variant="dark" />
            <button
              type="button"
              onClick={() => navigate("/app/profile")}
              aria-label={t("nav.profile")}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white font-display text-sm font-bold text-navy-800 shadow-soft"
            >
              {initial || <FiUser className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        <div className="mt-3">
          <SearchField value={query} onChange={setQuery} placeholder={t("home.searchPlaceholder")} label={t("home.searchLabel")} />
        </div>
      </header>

      <div className="flex-1 px-4 pb-6">
        {query.trim() ? (
          <div className="pt-4">
            <SearchResults
              results={results}
              loading={catalog.status === "loading"}
              failed={pricesFailed}
              onRetry={catalog.retry}
              onAddCategory={addCategory}
              onAddService={(s) =>
                openBooking(bookingRouteState({ categorySlug: s.categorySlug, serviceName: s.name, city }))
              }
              query={query.trim()}
              onAddAnything={() => openBooking({ presetCity: city })}
            />
          </div>
        ) : (
          <>
            {/* Hero banner with the worker illustration, then the two ways to book. */}
            <section aria-label={t("home.heroTitle")} className="mt-4 overflow-hidden rounded-3xl bg-gradient-to-br from-orange-500 via-orange-500 to-amber-400 p-5 text-white shadow-glow">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-extrabold leading-7">{t("home.heroTitle")}</h2>
                  <p className="mt-1 text-sm leading-5 text-orange-50">{t("home.heroSub")}</p>
                </div>
                <img src="/hero-worker.png" alt="" className="h-28 w-auto shrink-0 object-contain object-bottom" />
              </div>
            </section>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={requestToday}
                className="flex min-h-[9.5rem] flex-col justify-between rounded-2xl bg-navy-800 p-4 text-left text-white shadow-card transition active:scale-[0.98]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500">
                  <FiZap className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-display text-base font-bold leading-5">{t("home.instantTitle")}</span>
                  <span className="mt-1 block text-xs leading-4 text-navy-200">{t("home.instantSub")}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={scheduleLater}
                className="flex min-h-[9.5rem] flex-col justify-between rounded-2xl bg-emerald-500 p-4 text-left text-white shadow-card transition active:scale-[0.98]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
                  <FiCalendar className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-display text-base font-bold leading-5">{t("home.scheduleTitle")}</span>
                  <span className="mt-1 block text-xs leading-4 text-emerald-50">{t("home.scheduleSub")}</span>
                </span>
              </button>
            </div>

            {pricesFailed && (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <span>{t("common.pricesFailed")}</span>
                <button
                  type="button"
                  onClick={catalog.retry}
                  className="inline-flex items-center gap-1 font-semibold text-amber-900 underline"
                >
                  <FiRefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> {t("common.retry")}
                </button>
              </div>
            )}

            <div className="pt-6">
              <h2 className="mb-4 font-display text-xl font-bold text-navy-800">{t("home.categories")}</h2>
              <CategoryGrid items={items} />
            </div>

            {catalog.status === "loading" && items.length === 0 ? (
              <>
                <SectionDivider />
                <ServiceSectionSkeleton />
              </>
            ) : (
              sections.map((section) => (
                <div key={section.id}>
                  <SectionDivider />
                  <ServiceSection section={section} onAdd={addCategory} />
                </div>
              ))
            )}

            {/* Trust: counts come from the live catalog; the points are product facts, not promotions. */}
            <SectionDivider />
            <section aria-labelledby="trust-heading" className="my-6 rounded-3xl bg-navy-50 p-5">
              <h2 id="trust-heading" className="text-center font-display text-lg font-bold leading-6 text-navy-800">
                {t("home.trustHeading")}
              </h2>
              {items.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white p-4 text-center shadow-soft">
                    <p className="font-display text-3xl font-extrabold text-orange-600">{items.length}</p>
                    <p className="mt-1 text-xs text-slate-600">{t("home.statCategories")}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-4 text-center shadow-soft">
                    <p className="font-display text-3xl font-extrabold text-emerald-600">{catalog.services.length}</p>
                    <p className="mt-1 text-xs text-slate-600">{t("home.statServices")}</p>
                  </div>
                </div>
              )}
              <ul className="mt-5 space-y-3">
                {TRUST.map(({ icon: Icon, tone, key }) => (
                  <li key={key} className="flex items-center gap-3 text-sm text-slate-700">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    {t(key)}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>

      <LocationSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </MobileShell>
  );
}

const TRUST = [
  { icon: FiShield, tone: "bg-emerald-100 text-emerald-700", key: "home.trustPoint1" },
  { icon: FiClock, tone: "bg-sky-100 text-sky-700", key: "home.trustPoint2" },
  { icon: FiMessageCircle, tone: "bg-amber-100 text-amber-700", key: "home.trustPoint3" },
];

function SearchResults({ results, loading, failed, onRetry, onAddCategory, onAddService, query, onAddAnything }) {
  const { t } = useI18n();
  if (loading && !results?.items.length && !results?.services.length) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label={t("services.loading")}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-200/70" />
        ))}
      </div>
    );
  }

  const hasAny = results && (results.items.length > 0 || results.services.length > 0);

  return (
    <section aria-live="polite" className="space-y-5">
      {failed && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>{t("home.someFailed")}</span>
          <button type="button" onClick={onRetry} className="font-semibold underline">
            {t("common.retry")}
          </button>
        </div>
      )}

      {!hasAny && (
        <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-6 text-center">
          <FiSearch className="h-8 w-8 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm text-slate-600">{t("home.noMatch", { query })}</p>
          <button
            type="button"
            onClick={onAddAnything}
            className="mt-4 rounded-lg bg-orange-500 px-5 py-2 text-sm font-semibold text-white"
          >
            {t("home.bookNoCategory")}
          </button>
        </div>
      )}

      {results?.items.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("home.categories")}</p>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {results.items.map((item) => (
              <ServiceRow
                key={item.slug}
                to={`/app/services/${item.slug}`}
                slug={item.slug}
                title={item.name}
                subtitle={serviceCountLabel(item, t)}
                price={priceLabel(item, t)}
                onAdd={() => onAddCategory(item)}
              />
            ))}
          </ul>
        </div>
      )}

      {results?.services.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("home.servicesHeading")}</p>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {results.services.map((s) => (
              <ServiceRow
                key={s.id}
                to={`/app/services/${s.categorySlug}`}
                slug={s.categorySlug}
                title={s.name}
                subtitle={s.categoryName}
                price={servicePriceLabel(s, t)}
                onAdd={() => onAddService(s)}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default MobileHome;
