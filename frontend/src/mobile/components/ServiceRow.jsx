import { Link } from "react-router-dom";
import ServiceImage from "./ServiceImage";
import { useI18n } from "../i18n/useI18n";

/**
 * Compact list row used on the Services tab and in search results.
 * `to` is where tapping the row goes; `onAdd` is the Add button.
 */
function ServiceRow({ to, slug, title, subtitle = "", price = "", onAdd }) {
  const { t } = useI18n();
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Link to={to} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl">
        <ServiceImage size="row" slug={slug} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-[15px] font-semibold leading-5 text-navy-800">{title}</span>
          {subtitle && <span className="mt-0.5 block truncate text-[13px] text-slate-500">{subtitle}</span>}
          {price && <span className="mt-0.5 block truncate text-[13px] font-medium text-navy-800">{price}</span>}
        </span>
      </Link>
      <button
        type="button"
        onClick={onAdd}
        aria-label={t("card.addAria", { name: title })}
        className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg bg-orange-500 px-3.5 text-sm font-semibold text-white shadow-glow transition hover:bg-orange-600"
      >
        {t("card.add")}
      </button>
    </li>
  );
}

export default ServiceRow;
