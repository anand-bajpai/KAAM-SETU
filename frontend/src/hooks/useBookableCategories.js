import { useEffect, useState } from "react";
import { CATEGORIES } from "../constants";
import { getCategories } from "../services/serviceService";

// Static fallback (used until the API responds, and if it fails or no
// categories are seeded yet). Ids match the canonical Category slugs
// created by `npm run seed:categories` on the backend.
const FALLBACK = CATEGORIES.filter((c) => c.id !== "more").map(({ id, name }) => ({ id, name }));

/**
 * Bookable service categories as [{ id, name }] where `id` is the
 * canonical Category slug the backend stores on workers and bookings.
 * Never throws and never returns an empty list.
 */
export function useBookableCategories() {
  const [categories, setCategories] = useState(FALLBACK);

  useEffect(() => {
    let cancelled = false;
    getCategories()
      .then((data) => {
        const list = (data?.categories || [])
          .filter((c) => c?.slug && c?.name)
          .map((c) => ({ id: c.slug, name: c.name }));
        if (!cancelled && list.length > 0) setCategories(list);
      })
      .catch(() => {
        /* keep the static fallback */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return categories;
}

export default useBookableCategories;
