import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiArrowLeft } from "react-icons/fi";
import { useAuth } from "../context/AuthContext";
import { useUserLocation } from "../context/LocationContext";
import * as authService from "../services/authService";
import { returnPathAfterLogin } from "./mobileRoutes";
import { shouldAskLocation } from "./locationSetup";
import { useI18n } from "./i18n/useI18n";

const CODE_LENGTH = 6;
const DEFAULT_RESEND_SECONDS = 30;

/**
 * Enter the 6-digit code. It comes by SMS for a phone sign-in, or by email to
 * the Gmail address for a Google sign-in. The code is checked on the server,
 * and a correct code signs the customer in.
 */
function MobileOtp() {
  const { loginWithOtp } = useAuth();
  const { location: savedLocation } = useUserLocation();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state || {};
  const from = state.from;

  const [challengeId, setChallengeId] = useState(state.challengeId || "");
  const [maskedTarget, setMaskedTarget] = useState(state.maskedTarget || "");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resending, setResending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [staffBlocked, setStaffBlocked] = useState(false);
  const [cooldown, setCooldown] = useState(state.resendInSeconds ?? DEFAULT_RESEND_SECONDS);

  // Opened without a code request (refresh, typed URL): start again.
  useEffect(() => {
    if (!state.challengeId) navigate("/login", { replace: true });
  }, [state.challengeId, navigate]);

  // Counts down the resend cooldown.
  const cooling = cooldown > 0;
  useEffect(() => {
    if (!cooling) return undefined;
    const id = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [cooling]);

  const submit = async (value) => {
    if (verifying || !new RegExp(`^\\d{${CODE_LENGTH}}$`).test(value)) return;
    setError("");
    setNotice("");
    setVerifying(true);
    try {
      const user = await loginWithOtp(challengeId, value);
      const target = returnPathAfterLogin(from, user.role);
      const targetState = target === from?.pathname ? from?.state : undefined;
      // A new customer is asked for live location once, then goes on to where they were headed.
      if (shouldAskLocation({ role: user.role, savedLocation })) {
        navigate("/location-setup", { replace: true, state: { next: target, nextState: targetState } });
        return;
      }
      navigate(target, { replace: true, state: targetState });
    } catch (err) {
      if (err?.response?.data?.code === "STAFF_ACCOUNT") {
        setStaffBlocked(true);
        setError(t(state.kind === "google" ? "staff.googleBlocked" : "staff.phoneBlocked"));
        setCode("");
        setVerifying(false);
        return;
      }
      const attemptsLeft = err?.response?.data?.attemptsLeft;
      setError(attemptsLeft !== undefined ? t("otp.wrongAttempts", { count: attemptsLeft }) : err?.response?.data?.message || t("otp.failed"));
      setCode("");
      setVerifying(false);
    }
  };

  const handleChange = (e) => {
    const digits = e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH) submit(digits);
  };

  const resend = async () => {
    if (cooldown > 0 || resending || verifying) return;
    setResending(true);
    setError("");
    setNotice("");
    try {
      const data = await authService.resendLoginOtp(challengeId);
      setCode("");
      setChallengeId(data.challengeId);
      setMaskedTarget(data.maskedTarget);
      setCooldown(data.resendInSeconds ?? DEFAULT_RESEND_SECONDS);
      setNotice(t("otp.resent"));
    } catch (err) {
      const retry = err?.response?.data?.retryAfterSeconds;
      if (retry) setCooldown(retry);
      setError(err?.response?.data?.message || t("otp.failed"));
    } finally {
      setResending(false);
    }
  };

  const changeOption = () => navigate(state.kind === "google" ? "/welcome" : "/login", { replace: true, state: { from } });

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white px-5 pb-8 pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex items-center">
        <button
          type="button"
          onClick={changeOption}
          aria-label={t("login.backAria")}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-navy-800"
        >
          <FiArrowLeft className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-6">
        <h1 className="font-display text-2xl font-extrabold text-navy-800">{t("otp.title")}</h1>
        <p className="mt-1 text-sm text-slate-500">{t("otp.sub", { target: maskedTarget })}</p>
      </div>

      <div className="mt-8 space-y-4">
        <label className="sr-only" htmlFor="otp-code">{t("otp.placeholder")}</label>
        <input
          id="otp-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder={t("otp.placeholder")}
          value={code}
          onChange={handleChange}
          disabled={resending || verifying}
          aria-invalid={Boolean(error)}
          className={`w-full rounded-2xl border border-slate-300 bg-white px-4 py-4 text-center font-display text-2xl font-bold text-navy-800 outline-none placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-navy-600 disabled:opacity-60 ${code ? "tracking-[0.5em]" : ""}`}
        />

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {staffBlocked && (
          <Link to="/staff-login" className="text-sm font-semibold text-navy-800 underline">
            {t("staff.link")}
          </Link>
        )}
        {notice && !error && <p role="status" className="text-sm text-emerald-700">{notice}</p>}

        <button
          type="button"
          onClick={() => submit(code)}
          disabled={resending || verifying || code.length !== CODE_LENGTH}
          className="w-full rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition disabled:bg-slate-300 disabled:shadow-none"
        >
          {verifying ? t("otp.verifying") : t("otp.verify")}
        </button>
      </div>

      <div className="mt-6 flex flex-col items-center gap-3 text-sm">
        <button
          type="button"
          onClick={resend}
          disabled={resending || verifying || cooldown > 0}
          className="font-semibold text-navy-800 disabled:font-normal disabled:text-slate-400"
        >
          {cooldown > 0 ? t("otp.resendIn", { seconds: cooldown }) : t("otp.resend")}
        </button>
        <button type="button" onClick={changeOption} className="text-slate-500 underline">
          {state.kind === "google" ? t("otp.changeOption") : t("otp.change")}
        </button>
      </div>
    </div>
  );
}

export default MobileOtp;
