import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FiLock } from "react-icons/fi";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import { StepProgress, ServiceStep, AddressStep, ScheduleStep, ReviewStep, BookingSuccess } from "./booking/BookingSteps.jsx";
import {
  BOOKING_STEPS,
  validateStep,
  firstInvalidStep,
  buildBookingPayload,
  businessNow,
  presetServiceFor,
  selectionPrice,
} from "./booking/bookingSteps";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "./i18n/useI18n";
import { useUserLocation } from "../context/LocationContext";
import { useLocalizedCategories } from "./catalog/useLocalizedCategories";
import { useServiceCatalog } from "./catalog/useServiceCatalog";
import { buildCategoryItems } from "./catalog/serviceCatalog";
import * as bookingService from "../services/bookingService";
import * as authService from "../services/authService";
import { loadBookingDraft, saveBookingDraft, clearBookingDraft } from "../utils/bookingDraft";

const sessionStore = () => (typeof window !== "undefined" ? window.sessionStorage : null);

/**
 * Each step the customer moves forward adds one browser history entry tagged
 * with its step number. That lets Android Back move to the previous step
 * instead of leaving the booking, and survives a return to the flow.
 */
const STEP_KEY = "kaamsetuBookingStep";

function clampStep(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < BOOKING_STEPS.length ? n : 0;
}

/** Hides the on-screen keyboard before a step change so the next step is not covered. */
function blurActiveField() {
  const el = document.activeElement;
  if (el && typeof el.blur === "function") el.blur();
}

/**
 * Booking screen. Booking needs an account, so a guest sees a login gate here.
 * The chosen service and area are kept in route state and restored after login.
 */
function MobileBook() {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  const { t } = useI18n();

  if (loading) return null;

  if (!isAuthenticated) {
    const from = { pathname: "/app/book", state: location.state };
    return (
      <MobileShell>
        <TopBar title={t("book.title")} />
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-orange-50 text-orange-500">
            <FiLock className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 font-display text-xl font-bold text-navy-800">{t("book.loginTitle")}</h2>
          <p className="mt-2 text-sm text-slate-500">
            {t("book.loginSub")}
          </p>
          <div className="mt-6 w-full space-y-3">
            <Link to="/login" state={{ from }} className="block w-full rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow">
              {t("common.login")}
            </Link>
            <Link to="/register" state={{ from }} className="block w-full rounded-2xl border border-navy-200 py-3.5 font-display font-semibold text-navy-800">
              {t("book.createAccount")}
            </Link>
          </div>
        </div>
      </MobileShell>
    );
  }

  return <BookingFlow />;
}

/** The four-step flow. Rendered only for signed-in customers, so its hooks always run. */
function BookingFlow() {
  const routeState = useLocation().state || {};
  const { location: userLocation } = useUserLocation();
  const { user, setUser } = useAuth();
  const categories = useLocalizedCategories();
  const { t } = useI18n();
  const catalog = useServiceCatalog();
  const items = useMemo(() => buildCategoryItems(categories, catalog.services), [categories, catalog.services]);

  // Form state starts from a saved draft (survives re-login), then route presets, then the device location.
  const [form, setForm] = useState(() => {
    const draft = loadBookingDraft(sessionStore()) || {};
    const serviceName = routeState.presetServiceName || "";
    return {
      category: routeState.presetCategory || draft.category || "",
      description: draft.description ?? (serviceName ? serviceName : ""),
      // Name and email come from the account (phone sign-ups have neither yet), then the draft.
      name: user?.name || draft.name || "",
      email: user?.email || draft.email || "",
      address: draft.address ?? (userLocation?.area || ""),
      city: routeState.presetCity || draft.city || userLocation?.city || "",
      scheduledDate: routeState.presetDate ?? draft.scheduledDate ?? "",
      scheduledTime: draft.scheduledTime ?? "",
    };
  });
  const [stepIndex, setStepIndex] = useState(() => clampStep(window.history.state?.[STEP_KEY]));
  const [errors, setErrors] = useState({});
  const [pros, setPros] = useState(null);
  const [workerId, setWorkerId] = useState(routeState.presetWorkerId || "");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [created, setCreated] = useState(null);
  const inFlight = useRef(false);
  // History entries this flow has pushed above its starting entry. Always equals stepIndex.
  const stepDepth = useRef(stepIndex);
  // Errors to show once a history move (for example, jumping back to an invalid step) has landed.
  const pendingErrors = useRef(null);

  // Android/browser Back: restore the step (and any errors) recorded on that history entry.
  useEffect(() => {
    const onPop = () => {
      const target = clampStep(window.history.state?.[STEP_KEY]);
      stepDepth.current = target;
      setErrors(pendingErrors.current || {});
      pendingErrors.current = null;
      setStepIndex(target);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const serviceName = presetServiceFor({
    presetCategory: routeState.presetCategory,
    presetServiceName: routeState.presetServiceName,
    category: form.category,
  });

  // A category the live list no longer has is cleared so the customer picks again.
  // Nothing is chosen for them: the first category is never pre-selected.
  useEffect(() => {
    if (form.category && categories.length && !categories.some((c) => c.id === form.category)) {
      setForm((f) => ({ ...f, category: "" }));
    }
  }, [categories, form.category]);

  // Save the draft as the customer types, so a session that ends mid-form keeps it.
  useEffect(() => {
    if (!created) saveBookingDraft(sessionStore(), form);
  }, [form, created]);

  const selectedItem = items.find((i) => i.slug === form.category) || null;
  const selectedCategoryName = selectedItem?.name || form.category;
  const selectedPro = pros?.list?.find((w) => (w._id || w.id) === workerId) || null;
  const startingPrice = selectionPrice({
    services: catalog.services,
    categorySlug: form.category,
    serviceName,
    categoryStartingPrice: selectedItem?.startingPrice ?? null,
  });
  const { date: today, time: nowTime } = businessNow();

  const update = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    // A different category or city means the pro list no longer applies.
    if ("category" in patch || "city" in patch) {
      setPros(null);
      setWorkerId("");
    }
    // Changing either schedule field clears both schedule errors, since the time check depends on the date.
    const touched = Object.keys(patch);
    if ("scheduledDate" in patch || "scheduledTime" in patch) touched.push("scheduledDate", "scheduledTime");
    setErrors((prev) => {
      if (!touched.some((k) => k in prev)) return prev;
      const next = { ...prev };
      touched.forEach((k) => delete next[k]);
      return next;
    });
  };

  const loadPros = () => {
    if (!form.category || !form.city.trim()) return;
    setPros({ status: "loading", list: [] });
    bookingService
      .listEligibleWorkers({ category: form.category, city: form.city.trim() })
      .then(({ workers }) => setPros({ status: "ready", list: workers || [] }))
      .catch(() => setPros({ status: "error", list: [] }));
  };

  /** Moves back to an earlier step through browser history, so Back and the in-app button agree. */
  const goToStep = (target, stepErrors = {}) => {
    blurActiveField();
    const delta = stepDepth.current - target;
    if (delta <= 0) {
      setErrors(stepErrors);
      return;
    }
    pendingErrors.current = stepErrors;
    window.history.go(-delta);
  };

  const goBack = () => goToStep(stepIndex - 1);

  const goNext = () => {
    const { date, time } = businessNow();
    const stepErrors = validateStep(BOOKING_STEPS[stepIndex].key, form, date, time, t);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    const next = Math.min(BOOKING_STEPS.length - 1, stepIndex + 1);
    if (next === stepIndex) return;
    blurActiveField();
    window.history.pushState({ ...window.history.state, [STEP_KEY]: next }, "");
    stepDepth.current = next;
    setStepIndex(next);
  };

  const submit = async () => {
    // A double tap or a re-render while a request is in flight must not send a second booking.
    if (inFlight.current) return;

    const { date, time } = businessNow();
    const invalid = firstInvalidStep(form, date, time, t);
    if (invalid) {
      goToStep(invalid.index, invalid.errors);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setSubmitError("");
    try {
      // The server only accepts a booking once the account has a name and email, so
      // save the details first if they are new or changed.
      const name = form.name.trim();
      const email = form.email.trim().toLowerCase();
      if (name !== (user?.name || "") || email !== (user?.email || "")) {
        const { user: saved } = await authService.updateProfile({ name, email });
        setUser(saved);
      }
      const { booking } = await bookingService.createBooking(
        buildBookingPayload(form, workerId, { quickJob: Boolean(routeState.presetQuickJob) })
      );
      clearBookingDraft(sessionStore());
      setCreated(booking);
      // The confirmation replaces the form, so Back must not return to the steps.
      const back = stepDepth.current;
      stepDepth.current = 0;
      if (back > 0) window.history.go(-back);
    } catch (err) {
      setSubmitError(err?.response?.data?.message || t("book.sendFailed"));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  if (created) {
    return (
      <MobileShell>
        <TopBar title={t("book.requestSent")} fallback="/app" />
        <BookingSuccess booking={created} />
      </MobileShell>
    );
  }

  const step = BOOKING_STEPS[stepIndex].key;
  const isLast = stepIndex === BOOKING_STEPS.length - 1;

  return (
    <MobileShell>
      <TopBar title={t("book.title")} fallback="/app" onBack={stepIndex > 0 ? goBack : undefined} />
      <StepProgress current={stepIndex} />

      <div className="flex-1 px-4 pb-44 pt-5">
        {step === "service" && (
          <ServiceStep
            categories={categories}
            form={form}
            errors={errors}
            onChange={update}
            serviceName={serviceName}
            selectedItem={selectedItem}
          />
        )}
        {step === "address" && <AddressStep form={form} errors={errors} onChange={update} />}
        {step === "schedule" && (
          <ScheduleStep
            form={form}
            errors={errors}
            onChange={update}
            pros={pros}
            onLoadPros={loadPros}
            workerId={workerId}
            onPickWorker={setWorkerId}
            city={form.city.trim()}
            today={today}
            nowTime={nowTime}
          />
        )}
        {step === "review" && (
          <ReviewStep
            form={form}
            categoryName={selectedCategoryName}
            serviceName={serviceName}
            pro={selectedPro}
            startingPrice={startingPrice}
          />
        )}

        {submitError && (
          <p role="alert" className="mt-5 rounded-2xl bg-red-50 p-4 text-sm text-red-700">
            {submitError}
          </p>
        )}
      </div>

      {/* Sticky action bar, above the home-indicator area. */}
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-[430px] gap-3 border-t border-slate-200 bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
        {stepIndex > 0 && (
          <button
            type="button"
            onClick={goBack}
            disabled={submitting}
            className="rounded-2xl border border-navy-200 px-5 py-3.5 font-display font-semibold text-navy-800 disabled:opacity-50"
          >
            {t("common.back")}
          </button>
        )}
        {isLast ? (
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className="flex-1 rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow transition disabled:opacity-60"
          >
            {submitting ? t("book.submitting") : submitError ? t("book.tryAgain") : t("book.submit")}
          </button>
        ) : (
          <button
            type="button"
            onClick={goNext}
            className="flex-1 rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow transition"
          >
            {t("common.continue")}
          </button>
        )}
      </div>
    </MobileShell>
  );
}

export default MobileBook;
