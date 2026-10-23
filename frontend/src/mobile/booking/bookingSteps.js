/**
 * Pure rules for the mobile booking flow: step order, per-step validation,
 * the request payload and the history/selection helpers. No React and no
 * network, so they are unit tested.
 */

export const BOOKING_STEPS = [
  { key: "service", label: "Service" },
  { key: "address", label: "Address" },
  { key: "schedule", label: "Schedule" },
  { key: "review", label: "Review" },
];

/** Same limits the backend draft store uses (utils/bookingDraft.js). */
export const FIELD_MAX = {
  description: 2000,
  address: 300,
  city: 100,
  name: 100,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

import { defaultT } from "../i18n/i18n.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

/** The backend reads naive dates and times as India Standard Time, so the business clock is IST too. */
const BUSINESS_TIME_ZONE = "Asia/Kolkata";

const businessParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Today's date (YYYY-MM-DD) and the time (HH:mm) in India Standard Time. */
export function businessNow(now = new Date()) {
  const p = Object.fromEntries(businessParts.formatToParts(now).map((part) => [part.type, part.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Today as YYYY-MM-DD in the device's local calendar (kept for callers that need the device date). */
export function todayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Field errors for one step. An empty object means the step is valid. */
export function validateStep(stepKey, form, today = businessNow().date, nowTime = businessNow().time, t = defaultT) {
  const errors = {};

  const requireText = (field, key, max) => {
    const value = (form[field] || "").trim();
    if (!value) errors[field] = t(key);
    else if (max && value.length > max) errors[field] = t("err.tooLong", { max });
  };

  if (stepKey === "service") {
    if (!form.category) errors.category = t("err.category");
    requireText("description", "err.description", FIELD_MAX.description);
  }

  if (stepKey === "address") {
    // Phone sign-ups add their name and email here, once, before the first booking.
    requireText("name", "err.name", FIELD_MAX.name);
    if (!errors.name && (form.name || "").trim().length < 2) errors.name = t("err.name");
    if (!EMAIL_RE.test((form.email || "").trim())) errors.email = t("err.email");
    requireText("address", "err.address", FIELD_MAX.address);
    requireText("city", "err.city", FIELD_MAX.city);
  }

  if (stepKey === "schedule") {
    if (!form.scheduledDate || !DATE_RE.test(form.scheduledDate)) {
      errors.scheduledDate = t("err.date");
    } else if (form.scheduledDate < today) {
      errors.scheduledDate = t("err.pastDate");
    } else if (form.scheduledDate === today && form.scheduledTime && TIME_RE.test(form.scheduledTime) && form.scheduledTime < nowTime) {
      // The server rejects a time that has already passed today; catch it before the customer reaches review.
      errors.scheduledTime = t("err.pastTime");
    }
  }

  return errors;
}

/**
 * The first step that still has errors, with those errors, or null when the
 * whole form is valid. The review step has no inputs of its own.
 */
export function firstInvalidStep(form, today = businessNow().date, nowTime = businessNow().time, t = defaultT) {
  for (let index = 0; index < BOOKING_STEPS.length - 1; index += 1) {
    const errors = validateStep(BOOKING_STEPS[index].key, form, today, nowTime, t);
    if (Object.keys(errors).length > 0) return { index, errors };
  }
  return null;
}

/**
 * The service picked on the detail screen applies only while its category is
 * still selected. Otherwise the review would name a service from another category.
 */
export function presetServiceFor({ presetCategory = "", presetServiceName = "", category = "" }) {
  return presetServiceName && presetCategory && presetCategory === category ? presetServiceName : "";
}

/**
 * Reference price for the review step: the chosen service's catalog price when
 * that service is known, otherwise the lowest price in the category.
 */
export function selectionPrice({ services = [], categorySlug = "", serviceName = "", categoryStartingPrice = null }) {
  if (serviceName) {
    const wanted = serviceName.trim().toLowerCase();
    const match = services.find((s) => s.categorySlug === categorySlug && s.name.trim().toLowerCase() === wanted);
    if (match && match.basePrice != null) return match.basePrice;
  }
  return categoryStartingPrice;
}

/** Request body for POST /bookings. Mirrors the fields the backend already accepts. */
export function buildBookingPayload(form, workerId = "", options = {}) {
  const payload = {
    category: form.category,
    description: form.description.trim(),
    address: form.address.trim(),
    city: form.city.trim(),
    scheduledDate: form.scheduledDate,
    scheduledTime: form.scheduledTime || undefined,
  };
  if (workerId) payload.workerId = workerId;
  // "Get instant service" requests are quick jobs: workers get a ring alert for them.
  if (options.quickJob) payload.quickJob = true;
  return payload;
}
