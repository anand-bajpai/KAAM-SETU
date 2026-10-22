import { Link } from "react-router-dom";
import ServiceImage from "./ServiceImage";
import { formatRupees, serviceCountLabel } from "../catalog/serviceCatalog";
import { useI18n } from "../i18n/useI18n";

/** Placeholder with the same proportions as ServiceCard, shown while the catalog loads. */
export function ServiceCardSkeleton() {
  return (
    <div className="flex w-[9.75rem] shrink-0 snap-start animate-pulse flex-col gap-2" aria-hidden="true">
      <div className="aspect-square w-full rounded-xl bg-slate-200" />
      <div className="h-4 w-4/5 rounded bg-slate-200" />
      <div className="h-3 w-1/2 rounded bg-slate-200" />
      <div className="mt-2 h-8 w-full rounded bg-slate-200" />
    </div>
  );
}

/**
 * Card for one category in the horizontal rows: picture, two-line title, a
 * one-line count, the price, and a full-width Add button on its own row so
 * nothing overlaps. The picture and title link to the detail screen.
 */
function ServiceCard({ item, onAdd, unavailable = false }) {
  const { t } = useI18n();
  const hasPrice = item.startingPrice != null;
  return (
    <article className="flex w-[9.75rem] shrink-0 snap-start flex-col rounded-2xl border border-slate-200 bg-white p-2 shadow-soft">
      <Link to={`/app/services/${item.slug}`} className="flex flex-col rounded-xl">
        <ServiceImage slug={item.slug} size="card" />
        <h3 className="mt-2 line-clamp-2 min-h-[2.5rem] px-1 text-[15px] font-semibold leading-5 text-navy-800">{item.name}</h3>
      </Link>
      <p className="mt-1 truncate px-1 text-xs leading-4 text-slate-500">{serviceCountLabel(item, t)}</p>
      <p className="mt-2 min-h-[2.5rem] px-1 text-navy-800">
        {hasPrice ? (
          <>
            <span className="block text-[11px] leading-4 text-slate-500">{t("card.startsAt")}</span>
            <span className="text-[15px] font-bold leading-5">{formatRupees(item.startingPrice)}</span>
          </>
        ) : (
          <span className="text-xs leading-4 text-slate-500">{t("card.ratesOnProfile")}</span>
        )}
      </p>
      <button
        type="button"
        onClick={onAdd}
        disabled={unavailable}
        aria-label={t("card.addAria", { name: item.name })}
        className="mt-2 w-full rounded-xl bg-orange-500 py-2 text-sm font-semibold text-white shadow-glow transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none"
      >
        {unavailable ? t("card.unavailable") : t("card.add")}
      </button>
    </article>
  );
}

export default ServiceCard;
