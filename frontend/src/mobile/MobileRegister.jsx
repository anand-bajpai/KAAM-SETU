import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiArrowLeft } from "react-icons/fi";
import { useAuth } from "../context/AuthContext";
import PasswordInput from "../components/common/PasswordInput";
import { returnPathAfterLogin } from "./mobileRoutes";
import GoogleOption from "./GoogleOption";
import { useLoginOptions } from "./useLoginOptions";
import { useI18n } from "./i18n/useI18n";
import LanguageToggle from "./i18n/LanguageToggle";

/**
 * Mobile "create account" for customers. The backend requires name, email,
 * phone and password (POST /auth/register), so all four are collected here.
 */
function MobileRegister() {
  const { register } = useAuth();
  const { t } = useI18n();
  const options = useLoginOptions();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;

  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: name === "phone" ? value.replace(/\D/g, "").slice(0, 10) : value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const user = await register(form);
      const target = returnPathAfterLogin(from, user.role);
      navigate(target, { replace: true, state: target === from?.pathname ? from.state : undefined });
    } catch (err) {
      setError(err?.response?.data?.message || t("register.failed"));
    } finally {
      setSubmitting(false);
    }
  };

  const field = "w-full rounded-2xl border border-slate-300 bg-white px-4 py-3.5 text-navy-800 outline-none focus:border-navy-600";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white px-5 pb-8 pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate("/welcome", { state: { from } })}
          aria-label={t("common.back")}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-navy-800"
        >
          <FiArrowLeft className="h-5 w-5" />
        </button>
        <LanguageToggle />
      </div>

      <h1 className="mt-6 font-display text-2xl font-extrabold text-navy-800">{t("register.title")}</h1>
      <GoogleOption
        options={options}
        from={from}
        label={t("google.signUp")}
        disabled={submitting}
        className="mt-5"
      />
      <div className="my-4 flex items-center gap-3 text-xs uppercase text-slate-500">
        <span className="h-px flex-1 bg-slate-200" />
        {t("common.or")}
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="signup-name" className="mb-1 block text-sm font-medium text-slate-700">{t("register.name")}</label>
          <input id="signup-name" name="name" required value={form.name} onChange={handleChange} className={field} autoComplete="name" />
        </div>

        <div>
          <label htmlFor="signup-email" className="mb-1 block text-sm font-medium text-slate-700">{t("register.email")}</label>
          <input
            type="email"
            id="signup-email" name="email"
            required
            value={form.email}
            onChange={handleChange}
            className={field}
            autoComplete="email"
          />
        </div>

        <div>
          <label htmlFor="signup-phone" className="mb-1 block text-sm font-medium text-slate-700">{t("common.mobileNumber")}</label>
          <div className="flex items-center gap-3 rounded-2xl border border-slate-300 px-4 py-3.5 focus-within:border-navy-600">
            <span className="font-display font-semibold text-slate-700">+91</span>
            <input
              type="tel"
              inputMode="numeric"
              pattern="[6-9][0-9]{9}"
              id="signup-phone" name="phone"
              required
              value={form.phone}
              onChange={handleChange}
              autoComplete="tel-national"
              className="w-full bg-transparent text-navy-800 outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="signup-password" className="mb-1 block text-sm font-medium text-slate-700">{t("register.password")}</label>
          <PasswordInput
            id="signup-password" name="password"
            required
            minLength={8}
            value={form.password}
            onChange={handleChange}
            autoComplete="new-password"
            className="rounded-2xl"
            inputClassName="rounded-2xl border-slate-300 py-3.5 focus:border-navy-600"
          />
        </div>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition disabled:opacity-60"
        >
          {submitting ? t("register.creating") : t("register.submit")}
        </button>
      </form>

      <p className="mt-auto pt-8 text-center text-sm text-slate-600">
        {t("register.haveAccount")}{" "}
        <Link to="/password-login" state={{ from }} className="font-semibold text-navy-800">
          {t("register.loginLink")}
        </Link>
      </p>
    </div>
  );
}

export default MobileRegister;
