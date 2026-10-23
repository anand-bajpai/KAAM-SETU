import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiClipboard,
  FiEdit2,
  FiLock,
  FiHelpCircle,
  FiFileText,
  FiShield,
  FiBriefcase,
  FiLogOut,
  FiChevronRight,
  FiUser,
  FiPhone,
  FiMail,
} from "react-icons/fi";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import FormField from "./components/FormField";
import { inputClass } from "./components/inputStyles";
import { useAuth } from "../context/AuthContext";
import * as authService from "../services/authService";
import { useI18n } from "./i18n/useI18n";
import LanguageSwitch from "./i18n/LanguageSwitch";

function MenuItem({ to, icon: Icon, label, onClick }) {
  const body = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-navy-800">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="flex-1 text-left text-sm font-medium text-navy-800">{label}</span>
      <FiChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
    </>
  );
  const cls = "flex w-full items-center gap-3 px-4 py-3.5";
  return (
    <li>
      {to ? (
        <Link to={to} className={`${cls} hover:bg-slate-50`}>{body}</Link>
      ) : (
        <button type="button" onClick={onClick} className={`${cls} hover:bg-slate-50`}>{body}</button>
      )}
    </li>
  );
}

function DetailRow({ icon: Icon, label, value }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-navy-800">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="truncate text-sm font-medium text-navy-800">{value}</p>
      </div>
    </li>
  );
}

/**
 * Customer profile. A guest sees the log-in choice. Once signed in, the same
 * screen shows that customer's own profile: name, phone and email, with inline
 * editing (name and email) through PATCH /auth/profile.
 */
function MobileProfile() {
  const { user, isAuthenticated, logout, setUser } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", email: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // A Google account's email belongs to Google, so the server refuses to change it.
  const emailFromGoogle = user?.authProvider === "google";
  const initial = user?.name?.trim()?.[0]?.toUpperCase();

  const handleLogout = () => {
    logout();
    navigate("/welcome", { replace: true });
  };

  const startEdit = () => {
    setForm({ name: user?.name || "", email: user?.email || "" });
    setError("");
    setNotice("");
    setEditing(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setEditing(false);
    setError("");
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    if (saving) return;

    const name = form.name.trim();
    const email = form.email.trim();
    if (name.length < 2) {
      setError(t("profile.nameTooShort"));
      return;
    }

    // Only send what changed. An empty or unchanged email is left out, so the server never sees a blank address.
    const payload = { name };
    if (!emailFromGoogle && email && email !== user.email) payload.email = email;

    setSaving(true);
    setError("");
    try {
      const { user: updated } = await authService.updateProfile(payload);
      setUser(updated);
      setEditing(false);
      setNotice(t("profile.saved"));
    } catch (err) {
      setError(err?.response?.data?.message || t("profile.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <MobileShell nav>
      <TopBar title={t("nav.profile")} fallback="/app" />

      <div className="flex-1 space-y-5 px-4 py-4">
        <section className="flex items-center gap-4 rounded-3xl bg-navy-800 p-5 text-white shadow-card">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-500 font-display text-xl font-bold">
            {isAuthenticated && user.profileImage ? (
              <img src={user.profileImage} alt="" className="h-full w-full object-cover" />
            ) : isAuthenticated ? (
              initial || <FiUser className="h-6 w-6" />
            ) : (
              <FiLock className="h-6 w-6" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold">
              {isAuthenticated ? user.name?.trim() || t("profile.addName") : t("common.guest")}
            </p>
            <p className="truncate text-sm text-navy-200">
              {isAuthenticated ? user.phone || user.email : t("profile.guestSub")}
            </p>
          </div>
          {isAuthenticated && (
            <button
              type="button"
              onClick={startEdit}
              aria-label={t("profile.editProfile")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white"
            >
              <FiEdit2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </section>

        {notice && !editing && (
          <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {notice}
          </p>
        )}

        {!isAuthenticated && (
          <div className="grid grid-cols-2 gap-3">
            <Link to="/login" className="rounded-2xl bg-orange-500 py-3 text-center font-display font-semibold text-white shadow-glow">
              {t("common.login")}
            </Link>
            <Link to="/register" className="rounded-2xl border border-navy-200 py-3 text-center font-display font-semibold text-navy-800">
              {t("common.signup")}
            </Link>
          </div>
        )}

        {isAuthenticated && editing && (
          <form onSubmit={saveProfile} noValidate aria-labelledby="edit-profile-heading" className="space-y-4 rounded-2xl bg-white p-4 shadow-soft">
            <h2 id="edit-profile-heading" className="font-display text-base font-bold text-navy-800">
              {t("profile.editProfile")}
            </h2>

            <FormField id="profile-name" label={t("profile.nameLabel")}>
              <input
                id="profile-name"
                type="text"
                autoComplete="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass(false)}
              />
            </FormField>

            <FormField
              id="profile-email"
              label={t("profile.emailLabel")}
              hint={emailFromGoogle ? t("profile.emailFromGoogle") : t("profile.emailOptional")}
            >
              <input
                id="profile-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={form.email}
                disabled={emailFromGoogle}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={`${inputClass(false)} disabled:bg-slate-100 disabled:text-slate-500`}
              />
            </FormField>

            {error && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={cancelEdit}
                disabled={saving}
                className="rounded-2xl border border-navy-200 py-3 font-display font-semibold text-navy-800"
              >
                {t("profile.cancel")}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-2xl bg-orange-500 py-3 font-display font-semibold text-white shadow-glow transition disabled:bg-slate-300 disabled:shadow-none"
              >
                {saving ? t("profile.saving") : t("profile.save")}
              </button>
            </div>
          </form>
        )}

        {isAuthenticated && !editing && (
          <section aria-labelledby="details-heading" className="rounded-2xl bg-white pb-2 shadow-soft">
            <h2 id="details-heading" className="px-4 pt-4 font-display text-base font-bold text-navy-800">
              {t("profile.details")}
            </h2>
            <ul className="divide-y divide-slate-200">
              <DetailRow icon={FiUser} label={t("profile.nameLabel")} value={user.name?.trim() || t("profile.addName")} />
              <DetailRow icon={FiPhone} label={t("profile.phoneLabel")} value={user.phone || t("profile.notAdded")} />
              <DetailRow icon={FiMail} label={t("profile.emailLabel")} value={user.email || t("profile.notAdded")} />
            </ul>
          </section>
        )}

        <section className="rounded-2xl bg-white p-4 shadow-soft" aria-labelledby="settings-heading">
          <h2 id="settings-heading" className="font-display text-base font-bold text-navy-800">
            {t("profile.settings")}
          </h2>
          <p className="mb-3 mt-0.5 text-xs text-slate-500">{t("profile.languageHint")}</p>
          <p className="mb-2 text-sm font-medium text-slate-700">{t("profile.language")}</p>
          <LanguageSwitch />
        </section>

        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-soft">
          {isAuthenticated && <MenuItem to="/app/bookings" icon={FiClipboard} label={t("profile.bookings")} />}
          {isAuthenticated && <MenuItem icon={FiEdit2} label={t("profile.editProfile")} onClick={startEdit} />}
          {isAuthenticated && user.authProvider !== "phone" && (
            <MenuItem to="/account/change-password" icon={FiLock} label={t("profile.changePassword")} />
          )}
          <MenuItem to="/contact" icon={FiHelpCircle} label={t("profile.help")} />
          <MenuItem to="/terms" icon={FiFileText} label={t("profile.terms")} />
          <MenuItem to="/privacy" icon={FiShield} label={t("profile.privacy")} />
          <MenuItem to="/register-worker" icon={FiBriefcase} label={t("profile.partner")} />
        </ul>

        {isAuthenticated && (
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white py-3.5 font-semibold text-red-600"
          >
            <FiLogOut className="h-4 w-4" aria-hidden="true" /> {t("profile.logout")}
          </button>
        )}
      </div>
    </MobileShell>
  );
}

export default MobileProfile;
