import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FiLock } from "react-icons/fi";

import MobileShell from "./MobileShell";
import TopBar from "./TopBar";

import {
  StepProgress,
  ServiceStep,
  AddressStep,
  ScheduleStep,
  ReviewStep,
  BookingSuccess,
} from "./booking/BookingSteps.jsx";

import {
  BOOKING_STEPS,
  validateStep,
  firstInvalidStep,
  buildBookingPayload,
  businessNow,
  presetServiceFor,
  selectionPrice,
} from "./booking/bookingSteps.js";

import { useAuth } from "../context/AuthContext";
import { useI18n } from "./i18n/useI18n";
import { useUserLocation } from "../context/LocationContext";
import { useLocalizedCategories } from "./catalog/useLocalizedCategories";
import { useServiceCatalog } from "./catalog/useServiceCatalog";
import { buildCategoryItems } from "./catalog/serviceCatalog";

import * as bookingService from "../services/bookingService";
import * as authService from "../services/authService";

import {
  bookingSession, loadBookingDraft,
  saveBookingDraft,
  clearBookingDraft,
} from "../utils/bookingDraft";

const STEP_KEY = "kaamsetuBookingStep";

function clampStep(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < BOOKING_STEPS.length
    ? n
    : 0;
}

function blurActiveField() {
  const el = document.activeElement;

  if (el && typeof el.blur === "function") {
    el.blur();
  }
}

function MobileBook() {
  const { isAuthenticated, loading, user } = useAuth();
  const location = useLocation();
  const { t } = useI18n();

  if (loading) return null;

  if (!isAuthenticated) {
    const from = {
      pathname: "/app/book",
      state: location.state,
    };

    return (
      <MobileShell>
        <TopBar title={t("book.title")} />

        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-orange-50 text-orange-500">
            <FiLock className="h-7 w-7" aria-hidden="true" />
          </span>

          <h2 className="mt-5 font-display text-xl font-bold text-navy-800">
            {t("book.loginTitle")}
          </h2>

          <p className="mt-2 text-sm text-slate-500">
            {t("book.loginSub")}
          </p>

          <div className="mt-6 w-full space-y-3">
            <Link
              to="/login"
              state={{ from }}
              className="block w-full rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow"
            >
              {t("common.login")}
            </Link>

            <Link
              to="/register"
              state={{ from }}
              className="block w-full rounded-2xl border border-navy-200 py-3.5 font-display font-semibold text-navy-800"
            >
              {t("book.createAccount")}
            </Link>
          </div>
        </div>
      </MobileShell>
    );
  }

  return <BookingFlow key={user?._id || user?.id} />;
}

function BookingFlow() {
  const routeState = useLocation().state || {};
  const { location: userLocation } = useUserLocation();
  const { user, setUser } = useAuth();
  const owner = user?._id || user?.id;
  const categories = useLocalizedCategories();
  const { t } = useI18n();
  const catalog = useServiceCatalog();

  const items = useMemo(
    () => buildCategoryItems(categories, catalog.services),
    [categories, catalog.services]
  );

  const [form, setForm] = useState(() => {
    const draft = loadBookingDraft(bookingSession(), owner) || {};
    const serviceName = routeState.presetServiceName || "";

    return {
      category: routeState.presetCategory || draft.category || "",
      description: serviceName || draft.description || "",
      name: user?.name || draft.name || "",
      email: user?.email || draft.email || "",
      address: draft.address ?? userLocation?.area ?? "",
      city:
        routeState.presetCity ||
        draft.city ||
        userLocation?.city ||
        "",
      scheduledDate:
        routeState.presetDate ?? draft.scheduledDate ?? "",
      scheduledTime: draft.scheduledTime ?? "",
    };
  });

  const [stepIndex, setStepIndex] = useState(() =>
    clampStep(window.history.state?.[STEP_KEY])
  );

  const [errors, setErrors] = useState({});
  const [pros, setPros] = useState(null);
  const [workerId, setWorkerId] = useState(
    routeState.presetWorkerId || ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [created, setCreated] = useState(null);

  const inFlight = useRef(false);
  const stepDepth = useRef(stepIndex);
  const pendingErrors = useRef(null);

  useEffect(() => {
    const onPop = () => {
      const target = clampStep(window.history.state?.[STEP_KEY]);

      stepDepth.current = target;
      setErrors(pendingErrors.current || {});
      pendingErrors.current = null;
      setStepIndex(target);
    };

    window.addEventListener("popstate", onPop);

    return () => {
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  const serviceName = presetServiceFor({
    presetCategory: routeState.presetCategory,
    presetServiceName: routeState.presetServiceName,
    category: form.category,
  });

  useEffect(() => {
    if (
      form.category &&
      categories.length &&
      !categories.some((category) => category.id === form.category)
    ) {
      setForm((current) => ({
        ...current,
        category: "",
      }));
    }
  }, [categories, form.category]);

  useEffect(() => {
    if (!created) {
      saveBookingDraft(bookingSession(), form, owner);
    }
  }, [form, created, owner]);

  const selectedItem =
    items.find((item) => item.slug === form.category) || null;

  const selectedCategoryName = selectedItem?.name || form.category;

  const selectedPro =
    pros?.list?.find(
      (worker) => (worker._id || worker.id) === workerId
    ) || null;

  const startingPrice = selectionPrice({
    services: catalog.services,
    categorySlug: form.category,
    serviceName,
    categoryStartingPrice: selectedItem?.startingPrice ?? null,
  });

  const { date: today, time: nowTime } = businessNow();

  const update = (patch) => {
    setForm((current) => ({
      ...current,
      ...patch,
    }));

    if ("category" in patch || "city" in patch) {
      setPros(null);
      setWorkerId("");
    }

    const touched = Object.keys(patch);

    if ("scheduledDate" in patch || "scheduledTime" in patch) {
      touched.push("scheduledDate", "scheduledTime");
    }

    setErrors((previous) => {
      if (!touched.some((key) => key in previous)) {
        return previous;
      }

      const next = { ...previous };
      touched.forEach((key) => delete next[key]);

      return next;
    });
  };

  const loadPros = () => {
    if (!form.category || !form.city.trim()) return;

    setPros({
      status: "loading",
      list: [],
    });

    bookingService
      .listEligibleWorkers({
        category: form.category,
        city: form.city.trim(),
      })
      .then(({ workers }) => {
        setPros({
          status: "ready",
          list: workers || [],
        });
      })
      .catch(() => {
        setPros({
          status: "error",
          list: [],
        });
      });
  };

  const goToStep = (target, stepErrors = {}) => {
    blurActiveField();

    const safeTarget = clampStep(target);
    const delta = stepDepth.current - safeTarget;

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

    const stepErrors = validateStep(
      BOOKING_STEPS[stepIndex].key,
      form,
      date,
      time,
      t
    );

    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }

    setErrors({});

    const next = Math.min(
      BOOKING_STEPS.length - 1,
      stepIndex + 1
    );

    if (next === stepIndex) return;

    blurActiveField();

    window.history.pushState(
      {
        ...window.history.state,
        [STEP_KEY]: next,
      },
      ""
    );

    stepDepth.current = next;
    setStepIndex(next);
  };

  const submit = async () => {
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
      const name = form.name.trim();
      const email = form.email.trim().toLowerCase();

      if (
        name !== (user?.name || "") ||
        email !== (user?.email || "")
      ) {
        const { user: saved } = await authService.updateProfile({
          name,
          email,
        });

        setUser(saved);
      }

      const { booking } = await bookingService.createBooking(
        buildBookingPayload(form, workerId, {
          quickJob: Boolean(routeState.presetQuickJob),
        })
      );

      clearBookingDraft(bookingSession(), owner);
      setCreated(booking);

      const back = stepDepth.current;
      stepDepth.current = 0;

      if (back > 0) {
        window.history.go(-back);
      }
    } catch (err) {
      setSubmitError(
        err?.response?.data?.message || t("book.sendFailed")
      );
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  if (created) {
    return (
      <MobileShell>
        <TopBar
          title={t("book.requestSent")}
          fallback="/app"
        />
        <BookingSuccess booking={created} />
      </MobileShell>
    );
  }

  const step = BOOKING_STEPS[stepIndex].key;
  const isLast = stepIndex === BOOKING_STEPS.length - 1;

  return (
    <MobileShell>
      <TopBar
        title={t("book.title")}
        fallback="/app"
        onBack={stepIndex > 0 ? goBack : undefined}
      />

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

        {step === "address" && (
          <AddressStep
            form={form}
            errors={errors}
            onChange={update}
          />
        )}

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
          <p
            role="alert"
            className="mt-5 rounded-2xl bg-red-50 p-4 text-sm text-red-700"
          >
            {submitError}
          </p>
        )}
      </div>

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
            {submitting
              ? t("book.submitting")
              : submitError
                ? t("book.tryAgain")
                : t("book.submit")}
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
