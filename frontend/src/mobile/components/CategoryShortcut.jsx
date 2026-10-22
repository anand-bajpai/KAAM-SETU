import { Link } from "react-router-dom";
import { FiGrid } from "react-icons/fi";
import { categoryIcon } from "./categoryIcon";
import { categoryTone } from "./categoryTone";
import { useI18n } from "../i18n/useI18n";

/** One tile in the category grid: a colour tile with its icon and a two-line label. */
export function CategoryShortcut({ item }) {
  const Icon = categoryIcon(item.slug);
  const tone = categoryTone(item.slug);
  return (
    <Link to={`/app/services/${item.slug}`} className="flex min-w-0 flex-col items-center gap-2 text-center">
      <span className={`flex aspect-[5/4] w-full items-center justify-center rounded-2xl ${tone.tile} shadow-soft transition active:scale-95`}>
        <Icon className={`h-7 w-7 ${tone.icon}`} aria-hidden="true" />
      </span>
      <span className="line-clamp-2 min-h-[2rem] text-xs font-semibold leading-4 text-navy-800">{item.name}</span>
    </Link>
  );
}

/**
 * Four-column grid of category shortcuts. Shows up to two full rows; the last
 * tile always opens the full Services listing, so no category is ever hidden.
 */
export function CategoryGrid({ items, perPage = 8 }) {
  const { t } = useI18n();
  const visible = items.slice(0, perPage - 1);
  return (
    <ul className="grid grid-cols-4 gap-x-3 gap-y-4" aria-label={t("home.categories")}>
      {visible.map((item) => (
        <li key={item.slug} className="min-w-0">
          <CategoryShortcut item={item} />
        </li>
      ))}
      <li className="min-w-0">
        <Link to="/app/services" className="flex min-w-0 flex-col items-center gap-2 text-center">
          <span className="flex aspect-[5/4] w-full items-center justify-center rounded-2xl bg-navy-800 text-white shadow-soft transition active:scale-95">
            <FiGrid className="h-7 w-7" aria-hidden="true" />
          </span>
          <span className="line-clamp-2 min-h-[2rem] text-xs font-semibold leading-4 text-navy-800">{t("services.allServices")}</span>
        </Link>
      </li>
    </ul>
  );
}

export default CategoryShortcut;
