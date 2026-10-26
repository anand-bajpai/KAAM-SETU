import { useNavigate } from "react-router-dom";
import { FiArrowRight, FiBriefcase, FiTool } from "react-icons/fi";
import { useI18n } from "./i18n/useI18n";

/**
 * Shown after the language screen. The person says why they are here: to book
 * services (goes to log in or create an account) or to become a partner (goes to
 * the partner sign-up).
 */
function RoleChoice() {
  const navigate = useNavigate();
  const { t } = useI18n();

  const choices = [
    {
      key: "customer",
      to: "/welcome",
      icon: FiTool,
      title: t("role.customerTitle"),
      sub: t("role.customerSub"),
      primary: true,
    },
    {
      key: "partner",
      to: "/register-worker",
      icon: FiBriefcase,
      title: t("role.partnerTitle"),
      sub: t("role.partnerSub"),
      primary: false,
    },
  ];

  return (
    <div className="flex min-h-[100dvh] flex-col bg-gradient-to-b from-navy-800 via-navy-700 to-navy-600 px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] text-white">
      <div className="flex flex-col items-center text-center">
        <img src="/logo-icon.svg" alt="" width={48} height={54} className="mb-3 h-12 w-auto" />
        <p className="font-display text-xl font-extrabold">
          Kaam<span className="text-orange-400">Setu</span>
        </p>
      </div>

      <h1 className="mt-10 text-center font-display text-2xl font-extrabold text-white">{t("role.title")}</h1>
      <p className="mt-2 text-center text-sm text-navy-200">{t("role.sub")}</p>

      <div className="mt-8 space-y-4">
        {choices.map((choice) => {
          const Icon = choice.icon;
          return (
            <button
              key={choice.key}
              type="button"
              onClick={() => navigate(choice.to)}
              className={`flex w-full items-start gap-4 rounded-2xl px-5 py-5 text-left transition active:scale-[0.99] ${
                choice.primary
                  ? "bg-orange-500 text-white shadow-glow"
                  : "border border-white/25 bg-white/5 text-white hover:bg-white/10"
              }`}
            >
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                  choice.primary ? "bg-white/20" : "bg-white/10"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-bold">{choice.title}</span>
                <span className={`mt-1 block text-sm leading-snug ${choice.primary ? "text-orange-50" : "text-navy-200"}`}>
                  {choice.sub}
                </span>
              </span>
              <FiArrowRight className="mt-1 h-5 w-5 shrink-0" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default RoleChoice;
