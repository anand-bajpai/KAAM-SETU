import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiArrowLeft } from "react-icons/fi";
import * as authService from "../services/authService";
import { useLoginOptions } from "./useLoginOptions";
import MobileStaffLogin from "./MobileStaffLogin";
import GoogleOption from "./GoogleOption";
import { useI18n } from "./i18n/useI18n";

function MobileLogin({ passwordOnly = false }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  // `from` is set by ProtectedRoute / booking gate: { pathname, state }
  const from = location.state?.from;

  const options = useLoginOptions();
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [staffBlocked, setStaffBlocked] = useState(false);

  if (!options) return <p role="status" className="py-16 text-center">{t("common.loading")}</p>;
  if (passwordOnly || !options.phoneOtp) {
    return <MobileStaffLogin staff={false} options={options} />;
  }

  const phoneValid = /^[6-9]\d{9}$/.test(digits);

  const sendCode = async (e) => {
    e.preventDefault();
    if (!phoneValid || sending) return;
    setError("");
    setSending(true);
    try {
      const data = await authService.requestPhoneOtp(digits);
      navigate("/otp", {
        state: {
          kind: "phone",
          challengeId: data.challengeId,
          maskedTarget: data.maskedTarget,
          resendInSeconds: data.resendInSeconds,
          from,
        },
      });
    } catch (err) {
      if (err?.response?.status === 403) {
        setError(t("staff.phoneBlocked"));
        setStaffBlocked(true);
      } else {
        setError(err?.response?.data?.message || t("login.sendFailed"));
      }
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white px-5 pb-8 pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => navigate("/welcome", { state: { from } })}
          aria-label={t("login.backAria")}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-navy-800"
        >
          <FiArrowLeft className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-6">
        <h1 className="font-display text-2xl font-extrabold text-navy-800">{t("login.phoneTitle")}</h1>
        <p className="mt-1 text-sm text-slate-500">{t("login.phoneSub")}</p>
      </div>

      <form className="mt-8 space-y-4" onSubmit={sendCode}>
        <label className="flex min-h-[48px] cursor-text items-center gap-3 rounded-2xl border border-slate-300 px-4 py-3 focus-within:border-navy-600">
          <span className="font-display font-semibold text-slate-700">+91</span>
          <input
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder={t("login.phonePlaceholder")}
            value={digits}
            onChange={(e) => {
              setDigits(e.target.value.replace(/\D/g, "").slice(0, 10));
              setStaffBlocked(false);
            }}
            className="w-full bg-transparent text-lg font-semibold tracking-wide text-navy-800 outline-none placeholder:font-normal placeholder:text-slate-400"
            aria-label={t("login.phonePlaceholder")}
          />
        </label>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        {staffBlocked && (
          <Link to="/staff-login" className="block text-sm font-semibold text-navy-800 underline">
            {t("staff.link")}
          </Link>
        )}

        <button
          type="submit"
          disabled={!phoneValid || sending}
          className="w-full rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition disabled:bg-slate-300 disabled:shadow-none"
        >
          {sending ? t("login.sending") : t("login.sendCode")}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        {t("common.or")}
        <span className="h-px flex-1 bg-slate-200" />
      </div>

      <GoogleOption options={options} from={from} disabled={sending} />
      <Link to="/password-login" state={{ from }} className="mt-3 block rounded-2xl border border-navy-200 py-3 text-center font-semibold text-navy-800">
        {t("login.withPassword")}
      </Link>
      <Link to="/register" state={{ from }} className="mt-4 block py-2 text-center text-sm font-semibold text-navy-800 underline">
        {t("register.submit")}
      </Link>

      <p className="mt-auto pt-10 text-center text-sm text-slate-600">{t("login.newHereHint")}</p>
    </div>
  );
}

export default MobileLogin;
