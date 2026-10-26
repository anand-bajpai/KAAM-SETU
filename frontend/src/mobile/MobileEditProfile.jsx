import { useState } from "react";
import { useNavigate } from "react-router-dom";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import { useAuth } from "../context/AuthContext";
import * as authService from "../services/authService";
import { useI18n } from "./i18n/useI18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Edit name and email on the phone app. The mobile number is shown but not
 * changed here, since it is how the customer signs in. Gmail accounts keep
 * the email that comes from Google.
 */
function MobileEditProfile() {
  const { user, setUser } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ kind: "", message: "" });
  const [saving, setSaving] = useState(false);
  const emailLocked = user?.authProvider === "google";

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (name.trim().length < 2) next.name = t("err.name");
    if (!EMAIL_RE.test(email.trim())) next.email = t("err.email");
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setStatus({ kind: "", message: "" });
    try {
      const { user: saved } = await authService.updateProfile({
        name: name.trim(),
        email: email.trim().toLowerCase(),
      });
      setUser(saved);
      setStatus({ kind: "ok", message: t("edit.saved") });
      navigate("/app", { replace: true });
    } catch (err) {
      setStatus({ kind: "error", message: err?.response?.data?.message || t("edit.failed") });
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (invalid) =>
    `w-full rounded-2xl border bg-white px-4 py-3.5 text-[15px] text-navy-800 outline-none placeholder:text-slate-400 focus:border-navy-600 disabled:bg-slate-100 disabled:text-slate-500 ${
      invalid ? "border-red-400" : "border-slate-300"
    }`;

  return (
    <MobileShell>
      <TopBar title={t("profile.editProfile")} fallback="/app/profile" />
      <form onSubmit={submit} noValidate className="flex-1 space-y-5 px-4 py-5">
        <div className="space-y-5 rounded-2xl bg-white p-4 shadow-soft">
          <div>
            <label htmlFor="edit-name" className="mb-2 block text-sm font-medium text-slate-700">
              {t("book.nameLabel")}
            </label>
            <input
              id="edit-name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("book.namePlaceholder")}
              aria-invalid={Boolean(errors.name)}
              className={inputClass(Boolean(errors.name))}
            />
            {errors.name && <p className="mt-1.5 text-xs text-red-600">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="edit-email" className="mb-2 block text-sm font-medium text-slate-700">
              {t("book.emailLabel")}
            </label>
            <input
              id="edit-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={emailLocked}
              placeholder={t("book.emailPlaceholder")}
              aria-invalid={Boolean(errors.email)}
              className={inputClass(Boolean(errors.email))}
            />
            {errors.email && <p className="mt-1.5 text-xs text-red-600">{errors.email}</p>}
            {emailLocked && <p className="mt-1.5 text-xs text-slate-500">{t("edit.emailFromGoogle")}</p>}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">{t("edit.phone")}</p>
            <p className="rounded-2xl bg-slate-100 px-4 py-3.5 text-[15px] text-slate-600">{user?.phone || "—"}</p>
            <p className="mt-1.5 text-xs text-slate-500">{t("edit.phoneHint")}</p>
          </div>
        </div>

        {status.message && (
          <p role="status" className={`text-sm ${status.kind === "ok" ? "text-emerald-700" : "text-red-600"}`}>
            {status.message}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition disabled:bg-slate-300 disabled:shadow-none"
        >
          {saving ? t("edit.saving") : t("edit.save")}
        </button>
      </form>
    </MobileShell>
  );
}

export default MobileEditProfile;
