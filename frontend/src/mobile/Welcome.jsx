import { Link, useLocation } from "react-router-dom";
import { FiPhone, FiArrowRight, FiCheck } from "react-icons/fi";
import GoogleOption from "./GoogleOption";
import { useLoginOptions } from "./useLoginOptions";
import { useI18n } from "./i18n/useI18n";

function Welcome() {
  const { t } = useI18n();
  const options = useLoginOptions();
  const { state } = useLocation();

  return (
    <div className="welcome-compact flex min-h-[100dvh] flex-col bg-white">
      {/* Hero */}
      <div className="welcome-hero flex flex-1 flex-col bg-gradient-to-b from-navy-800 via-navy-700 to-navy-600 px-6 pb-6 pt-[calc(1.5rem+env(safe-area-inset-top))] text-white">
        <div className="flex items-center gap-2 font-display text-xl font-extrabold">
          <img src="/logo-icon.svg" alt="" width={28} height={32} className="h-8 w-auto" />
          <span>
            Kaam<span className="text-orange-400">Setu</span>
          </span>
        </div>

        {/* Text and the worker photo sit in separate columns, so the photo never covers the text.
            The column widths scale with the screen. */}
        <div className="welcome-grid mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <div className="min-w-0">
            <h1 className="welcome-title font-display text-[clamp(1.6rem,7vw,2rem)] font-extrabold leading-tight text-white">
              {t("welcome.heroTitle")}
            </h1>
            <p className="welcome-sub mt-2 text-sm text-navy-100">{t("welcome.heroSub")}</p>

            {/* Trust points */}
            <ul className="welcome-chips mt-4 flex flex-col items-start gap-2" aria-label={t("welcome.heroTitle")}>
              {[t("welcome.chipVerified"), t("welcome.chipPayAfter"), t("welcome.chipLanguage")].map((text) => (
                <li key={text} className="flex max-w-full items-center gap-2 rounded-2xl bg-white/10 py-1.5 pl-1.5 pr-3 text-left text-sm font-medium leading-snug text-white backdrop-blur">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-navy-900">
                    <FiCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative w-[clamp(96px,30vw,168px)] shrink-0">
            <img src="/hero-worker.png" alt="" className="block h-auto w-full object-contain" />
            {/* Verification tag on the photo */}
            <span className="absolute -left-3 bottom-[38%] flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-soft">
              <FiCheck className="h-3 w-3" aria-hidden="true" />
              {t("welcome.badgeVerified")}
            </span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="welcome-sheet relative z-10 -mt-6 rounded-t-3xl bg-white px-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-7 shadow-card">
        <h2 className="font-display text-lg font-bold text-navy-800">{t("welcome.startTitle")}</h2>
        <p className="welcome-start-sub mb-5 text-sm text-slate-500">{t("welcome.startSub")}</p>

        <div className="space-y-3">
          <Link
            to="/login" state={state}
            className="welcome-action flex w-full items-center justify-between rounded-2xl bg-orange-500 px-5 py-4 font-display font-semibold text-white shadow-glow transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <FiPhone className="h-5 w-5" aria-hidden="true" />
              {t("common.login")}
            </span>
            <FiArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>

          <GoogleOption
            options={options}
            from={state?.from}
            label={t("google.continue")}
            className="welcome-action"
          />
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm font-semibold">
            <Link to="/register" state={state} className="inline-flex min-h-11 items-center text-navy-800 underline">
              {t("register.submit")}
            </Link>
            <Link to="/app" className="inline-flex min-h-11 items-center text-slate-600">
              {t("welcome.skip")}
            </Link>
          </div>
        </div>

        <p className="welcome-footnote mt-4 text-center text-[11px] leading-relaxed text-slate-400">
          {t("welcome.termsPrefix")}{" "}
          <Link to="/terms" className="inline-block py-2 underline">
            {t("common.terms")}
          </Link>{" "}
          {t("welcome.termsAnd")}{" "}
          <Link to="/privacy" className="inline-block py-2 underline">
            {t("common.privacy")}
          </Link>
          {t("welcome.termsSuffix")}
        </p>
      </div>
    </div>
  );
}

export default Welcome;
