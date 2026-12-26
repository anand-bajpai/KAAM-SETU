import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiArrowLeft } from "react-icons/fi";
import GoogleOption from "./GoogleOption";
import { useAuth } from "../context/AuthContext";
import { returnPathAfterLogin } from "./mobileRoutes";
import { useI18n } from "./i18n/useI18n";

/**
 * Staff and customers with a password use the same authenticated endpoint.
 * The server determines the role, regardless of the entry screen.
 */
function MobileStaffLogin({ staff = true, options }) {
  const from = useLocation().state?.from;
  const { login } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ identifier: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const user = await login({ identifier: form.identifier.trim(), password: form.password });
      const target = returnPathAfterLogin(from, user.role);
      navigate(target, { replace: true, state: target === from?.pathname ? from.state : undefined });
    } catch (err) {
      setError(err?.response?.data?.message || t("staffLogin.failed"));
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full rounded-2xl border border-slate-300 bg-white px-4 py-3.5 text-navy-800 outline-none placeholder:text-slate-400 focus:border-navy-600";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex items-center">
        <Link
          to={staff ? "/login" : "/welcome"} state={{ from }}
          aria-label={t("login.backAria")}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-navy-800"
        >
          <FiArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-6">
        <h1 className="font-display text-2xl font-extrabold text-navy-800">{staff ? t("staffLogin.title") : t("common.login")}</h1>
        <p className="mt-1 text-sm text-slate-500">{staff ? t("staffLogin.sub") : t("login.passwordHint")}</p>
      </div>

      <form className="mt-8 space-y-4" onSubmit={submit}>
        <div>
          <label htmlFor="staff-email" className="mb-1.5 block text-sm font-semibold text-slate-700">
            {staff ? t("staffLogin.email") : t("login.identifier")}
          </label>
          <input
            id="staff-email"
            type={staff ? "email" : "text"}
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            required
            value={form.identifier}
            onChange={(e) => setForm((f) => ({ ...f, identifier: e.target.value }))}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="staff-password" className="mb-1.5 block text-sm font-semibold text-slate-700">
            {t("staffLogin.password")}
          </label>
          <input
            id="staff-password"
            type="password"
            autoComplete="current-password"
            required
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            className={inputClass}
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-2xl bg-navy-800 py-4 font-display font-semibold text-white transition disabled:opacity-60"
        >
          {submitting ? t("staffLogin.submitting") : t("staffLogin.submit")}
        </button>
      </form>
      {!staff && <GoogleOption options={options} from={from} disabled={submitting} className="mt-4" />}

      <div className="mt-6 flex flex-col items-center gap-3 text-sm font-semibold text-navy-800">
        <Link to="/forgot-password" className="py-2 underline">{t("login.forgot")}</Link>
        {staff ? (
          <Link to="/login" state={{ from }} className="py-2">{t("common.login")}</Link>
        ) : (
          <Link to="/register" state={{ from }} className="py-2">{t("register.submit")}</Link>
        )}
      </div>
    </div>
  );
}

export default MobileStaffLogin;
