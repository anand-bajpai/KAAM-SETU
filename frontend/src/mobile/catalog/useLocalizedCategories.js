import { useMemo } from "react";
import { useBookableCategories } from "../../hooks/useBookableCategories";
import { useI18n } from "../i18n/useI18n";
import { translateCategory } from "../i18n/i18n.js";

/**
 * The bookable categories with names shown in the customer's language. Only the
 * mobile app uses this, so the desktop site keeps the database names.
 */
export function useLocalizedCategories() {
  const categories = useBookableCategories();
  const { lang } = useI18n();
  return useMemo(
    () => categories.map((c) => ({ ...c, name: translateCategory(lang, c.id, c.name) })),
    [categories, lang]
  );
}

export default useLocalizedCategories;
