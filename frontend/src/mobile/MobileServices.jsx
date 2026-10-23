import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { FiChevronLeft, FiRefreshCw } from "react-icons/fi";
import MobileShell from "./MobileShell";
import SearchField from "./components/SearchField";
import { useI18n } from "./i18n/useI18n";
import ProfileButton from "./ProfileButton";
import ServiceRow from "./components/ServiceRow";
import { useLocalizedCategories } from "./catalog/useLocalizedCategories";
import { useServiceCatalog } from "./catalog/useServiceCatalog";
import { useUserLocation } from "../context/LocationContext";
import {
  buildCategoryItems,
  buildSections,
  findSection,
  searchCatalog,
  priceLabel,
  serviceCountLabel,
  servicePriceLabel,
  bookingRouteState,
} from "./catalog/serviceCatalog";

/**
 * Services tab: every bookable category, grouped like Home. `?section=<id>`
 * opens one section as a dedicated listing (the target of "See all").
 */
function MobileServices() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { location } = useUserLocation();
  const categories = useLocalizedCategories();
  const { t } = useI18n();
  const catalog = useServiceCatalog();
  const [query, setQuery] = useState("");

  const city = location?.city || "";
  const items = useMemo(() => buildCategoryItems(categories, catalog.services), [categories, catalog.services]);
  const sections = useMemo(() => buildSections(items, t), [items, t]);
  const sectionId = params.get("section");
  const section = sectionId ? findSection(sections, sectionId) : null;
  const results = useMemo(() => searchCatalog(query, items, catalog.services), [query, items, catalog.services]);

  const bookCategory = (item) =>
    navigate("/app/book", { state: bookingRouteState({ categorySlug: item.slug, city }) });

  const title = section ? section.title : t("services.title");

  return (
    <MobileShell nav>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        {section && (
          <Link
            to="/app/services"
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-orange-600"
          >
            <FiChevronLeft className="h-4 w-4" aria-hidden="true" /> {t("services.allServices")}
          </Link>
        )}
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-lg font-bold text-navy-800">{title}</h1>
          <ProfileButton />
        </div>
        {section?.subtitle && <p className="text-xs text-slate-500">{section.subtitle}</p>}
        <div className="mt-3">
          <SearchField value={query} onChange={setQuery} placeholder={t("services.search")} label={t("services.search")} />
        </div>
      </header>

      <div className="flex-1 space-y-6 px-4 py-4">
        {catalog.status === "error" && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span>{t("common.pricesFailed")}</span>
            <button type="button" onClick={catalog.retry} className="inline-flex min-h-[44px] items-center gap-1 font-semibold underline">
              <FiRefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> {t("common.retry")}
            </button>
          </div>
        )}

        {query.trim() ? (
          <SearchList results={results} onBookCategory={bookCategory} onBookService={(s) =>
            navigate("/app/book", { state: bookingRouteState({ categorySlug: s.categorySlug, serviceName: s.name, city }) })
          } />
        ) : catalog.status === "loading" && items.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500" role="status">{t("services.loading")}</p>
        ) : section ? (
          <Group items={section.items} onBook={bookCategory} />
        ) : sections.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-600">
            {t("services.none")}
          </p>
        ) : (
          sections.map((s) => (
            <section key={s.id} aria-labelledby={`services-${s.id}`}>
              <div className="mb-2 flex items-end justify-between">
                <h2 id={`services-${s.id}`} className="font-display text-sm font-bold text-navy-800">
                  {s.title}
                </h2>
                <Link to={`/app/services?section=${s.id}`} className="inline-flex min-h-[44px] items-center text-xs font-semibold text-orange-600">
                  {t("common.seeAll")}
                </Link>
              </div>
              <Group items={s.items} onBook={bookCategory} />
            </section>
          ))
        )}
      </div>
    </MobileShell>
  );
}

function Group({ items, onBook }) {
  const { t } = useI18n();
  return (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      {items.map((item) => (
        <ServiceRow
          key={item.slug}
          to={`/app/services/${item.slug}`}
          slug={item.slug}
          title={item.name}
          subtitle={serviceCountLabel(item, t)}
          price={priceLabel(item, t)}
          onAdd={() => onBook(item)}
        />
      ))}
    </ul>
  );
}

function SearchList({ results, onBookCategory, onBookService }) {
  const { t } = useI18n();
  const none = !results || (results.items.length === 0 && results.services.length === 0);
  if (none) {
    return <p className="py-10 text-center text-sm text-slate-500">{t("services.noMatch")}</p>;
  }
  return (
    <div className="space-y-6">
      {results.items.length > 0 && <Group items={results.items} onBook={onBookCategory} />}
      {results.services.length > 0 && (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {results.services.map((s) => (
            <ServiceRow
              key={s.id}
              to={`/app/services/${s.categorySlug}`}
              slug={s.categorySlug}
              title={s.name}
              subtitle={s.categoryName}
              price={servicePriceLabel(s, t)}
              onAdd={() => onBookService(s)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export default MobileServices;
