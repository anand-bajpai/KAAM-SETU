import { defaultT } from "./i18n/i18n.js";

/**
 * Label for a booking's scheduled date in the mobile list. A date given with no
 * time is stored at midnight, which would read as a 12:00 am appointment, so
 * midnight means "time to be confirmed" (same rule as the booking detail screen).
 */
export function formatBookingWhen(value, t = defaultT, locale = "en-IN") {
  if (!value) return t("when.none");
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return t("when.none");
  const dateOnly = d.toLocaleDateString(locale, { dateStyle: "medium" });
  if (d.getHours() === 0 && d.getMinutes() === 0) return t("when.tbc", { date: dateOnly });
  return d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}
