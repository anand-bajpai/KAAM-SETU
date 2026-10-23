import { Link } from "react-router-dom";
import ServiceCard, { ServiceCardSkeleton } from "./ServiceCard";
import { useI18n } from "../i18n/useI18n";

/** Grey band between sections, full-bleed inside the page padding. */
export function SectionDivider() {
  return <div className="-mx-4 h-2 bg-slate-100" aria-hidden="true" />;
}

/**
 * A titled discovery row: heading, subtitle, a "See all" link to its dedicated
 * listing, and a horizontal carousel of cards. The next card peeks off the edge.
 */
function ServiceSection({ section, onAdd }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby={`section-${section.id}`} className="py-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`section-${section.id}`} className="font-display text-xl font-bold leading-7 text-navy-800">
            {section.title}
          </h2>
          {section.subtitle && <p className="text-sm text-slate-500">{section.subtitle}</p>}
        </div>
        <Link
          to={`/app/services?section=${section.id}`}
          className="inline-flex min-h-[44px] shrink-0 items-center text-sm font-semibold text-orange-600"
          aria-label={t("common.seeAllAria", { title: section.title })}
        >
          {t("common.seeAll")}
        </Link>
      </div>
      <div className="-mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {section.items.map((item) => (
          <ServiceCard key={item.slug} item={item} onAdd={() => onAdd(item)} />
        ))}
      </div>
    </section>
  );
}

export function ServiceSectionSkeleton({ title = "" }) {
  const { t } = useI18n();
  return (
    <section aria-busy="true" aria-label={title || t("services.loading")} className="py-6">
      {title && <h2 className="mb-4 font-display text-xl font-bold text-navy-800">{title}</h2>}
      <div className="-mx-4 flex gap-4 overflow-hidden px-4">
        {[0, 1, 2].map((i) => (
          <ServiceCardSkeleton key={i} />
        ))}
      </div>
    </section>
  );
}

export default ServiceSection;
