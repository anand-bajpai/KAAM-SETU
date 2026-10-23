import { useNavigate } from "react-router-dom";
import { FiUser } from "react-icons/fi";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "./i18n/useI18n";

/**
 * The single entry point to the customer profile: a round button at the top
 * right of each main screen. Shows the customer's initial, or a person icon.
 * Used in place of a bottom-bar tab.
 */
function ProfileButton({ variant = "light" }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useI18n();
  const initial = user?.name?.trim()?.[0]?.toUpperCase();

  const look =
    variant === "dark"
      ? "bg-white text-navy-800 shadow-soft"
      : "border border-slate-200 bg-white text-navy-800 shadow-soft";

  return (
    <button
      type="button"
      onClick={() => navigate("/app/profile")}
      aria-label={t("nav.profile")}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold ${look}`}
    >
      {initial || <FiUser className="h-5 w-5" aria-hidden="true" />}
    </button>
  );
}

export default ProfileButton;
