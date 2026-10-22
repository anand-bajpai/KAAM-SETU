import { FiTool } from "react-icons/fi";
import { CATEGORIES } from "../../constants";

const ICON_BY_SLUG = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.icon]));

/** Icon for a category slug. Unknown slugs get a generic tool icon. */
export function categoryIcon(slug) {
  return ICON_BY_SLUG[slug] || FiTool;
}
