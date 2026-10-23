import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FiArrowRight, FiCheck, FiMapPin, FiNavigation } from "react-icons/fi";
import { useUserLocation } from "../context/LocationContext";
import { markLocationPrompted } from "./locationSetup";
import { CUSTOMER_HOME } from "./routePaths";
import { useI18n } from "./i18n/useI18n";

/**
 * Asked once, right after a customer signs in. The browser's permission prompt
 * appears from the button tap, which browsers require. A found location is shown
 * and the person continues. A denied or failed request leaves a box to type the
 * area, so nobody is stuck.
 */
function LocationSetup() {
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const { t } = useI18n();
  const { location: saved, detect, setManual } = useUserLocation();

  const next = routerLocation.state?.next || CUSTOMER_HOME;
  const nextState = routerLocation.state?.nextState;

  // idle | detecting | done | denied | error
  const [phase, setPhase] = useState("idle");
  const [text, setText] = useState("");
  const [manualError, setManualError] = useState("");

  useEffect(() => {
    markLocationPrompted();
    // If the browser already refused location, skip the button and show the fallback.
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((permission) => {
        if (permission.state === "denied") setPhase("denied");
      })
      .catch(() => {
        /* the permission API is not available everywhere; the button still works */
      });
  }, []);

  const locate = async () => {
    setPhase("detecting");
    const result = await detect();
    setPhase(result === "ok" ? "done" : result);
  };

  const saveManual = (e) => {
    e.preventDefault();
    setManualError("");
    if (setManual(text)) setPhase("done");
    else setManualError(t("location.invalid"));
  };

  const finish = () => navigate(next, { replace: true, state: nextState });

  const found = phase === "done" && saved;
  const canTypeArea = phase === "denied" || phase === "error";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex justify-end">
        <button type="button" onClick={finish} className="text-sm font-semibold text-slate-500">
          {t("setup.later")}
        </button>
      </div>

      <div className="mt-6 flex flex-col items-center text-center">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-orange-50 text-orange-500">
          <FiMapPin className="h-9 w-9" aria-hidden="true" />
        </span>
        <h1 className="mt-6 font-display text-2xl font-extrabold text-navy-800">{t("setup.title")}</h1>
        <p className="mt-2 max-w-xs text-sm text-slate-500">{t("setup.sub")}</p>
      </div>

      <div className="mt-8 space-y-4">
        {found ? (
          <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-4">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
              <FiCheck className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-navy-800">{t("setup.found")}</p>
              <p className="text-sm text-slate-700">{[saved.area, saved.city].filter(Boolean).join(", ")}</p>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={locate}
              disabled={phase === "detecting"}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition active:scale-[0.99] disabled:opacity-60"
            >
              <FiNavigation className="h-4 w-4" aria-hidden="true" />
              {phase === "detecting"
                ? t("location.finding")
                : phase === "idle"
                  ? t("setup.allow")
                  : t("setup.retry")}
            </button>

            {phase === "detecting" && (
              <p role="status" className="text-center text-xs text-slate-500">
                {t("location.findingStatus")}
              </p>
            )}

            {canTypeArea && (
              <>
                <p role="alert" className="text-center text-sm text-red-600">
                  {t(phase === "denied" ? "location.denied" : "location.error")}
                </p>
                <form onSubmit={saveManual} className="space-y-3">
                  <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={t("location.placeholder")}
                    aria-label={t("location.areaAria")}
                    className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-navy-800 outline-none focus:border-navy-600"
                  />
                  {manualError && <p className="text-xs text-red-600">{manualError}</p>}
                  <button
                    type="submit"
                    className="w-full rounded-2xl border border-navy-200 py-3 font-display font-semibold text-navy-800 hover:bg-navy-50"
                  >
                    {t("location.save")}
                  </button>
                </form>
              </>
            )}
          </>
        )}
      </div>

      {found && (
        <button
          type="button"
          onClick={finish}
          className="mt-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition active:scale-[0.99]"
        >
          {t("common.continue")}
          <FiArrowRight aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export default LocationSetup;
