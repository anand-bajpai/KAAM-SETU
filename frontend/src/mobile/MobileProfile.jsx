import { Link, useNavigate } from "react-router-dom";
import { FiClipboard, FiEdit2, FiLock, FiHelpCircle, FiFileText, FiShield, FiBriefcase, FiLogOut, FiChevronRight, FiUser } from "react-icons/fi";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import { useAuth } from "../context/AuthContext";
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

function MobileProfile() {
  const { user, isAuthenticated, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/welcome", { replace: true });
  };

  return (
    <MobileShell nav>
      <TopBar title={t("nav.profile")} fallback="/app" />

      <div className="flex-1 space-y-5 px-4 py-4">
        <section className="flex items-center gap-4 rounded-3xl bg-navy-800 p-5 text-white shadow-card">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-orange-500 font-display text-xl font-bold">
            {isAuthenticated ? user.name?.trim()?.[0]?.toUpperCase() || <FiUser className="h-6 w-6" /> : <FiLock className="h-6 w-6" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold">
              {isAuthenticated ? user.name || t("profile.addName") : t("common.guest")}
            </p>
            <p className="truncate text-sm text-navy-200">
              {isAuthenticated ? user.phone || user.email : t("profile.guestSub")}
            </p>
          </div>
        </section>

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
          {isAuthenticated && <MenuItem to="/account/profile" icon={FiEdit2} label={t("profile.editProfile")} />}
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
