import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiCreditCard, FiInfo } from "react-icons/fi";
import MobileShell from "./MobileShell";
import { useAuth } from "../context/AuthContext";
import * as bookingService from "../services/bookingService";
import { hasPaymentRecord } from "./paymentHistory";
import { useI18n } from "./i18n/useI18n";
import LanguageToggle from "./i18n/LanguageToggle";

const PAYMENT_KEY = {
  pending: "payment.pending",
  processing: "payment.processing",
  paid: "payment.paid",
  failed: "payment.failed",
  cancelled: "payment.cancelled",
  refunded: "payment.refunded",
};

/**
 * Payments tab. There is no stored-balance feature on the backend, so this screen
 * shows no balance. It lists the payments tied to the customer's bookings.
 */
function MobileWallet() {
  const { isAuthenticated, loading } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [payments, setPayments] = useState(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let cancelled = false;
    bookingService
      .listMyBookings()
      .then(({ bookings }) => {
        if (cancelled) return;
        setPayments((bookings || []).filter(hasPaymentRecord));
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (loading) return null;

  return (
    <MobileShell nav>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-lg font-bold text-navy-800">{t("payments.title")}</h1>
          <LanguageToggle />
        </div>
      </header>

      <div className="flex-1 space-y-5 px-4 py-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="flex items-center gap-2 font-display text-sm font-semibold text-navy-800">
            <FiCreditCard className="h-4 w-4 text-orange-600" aria-hidden="true" /> {t("payments.howTitle")}
          </p>
          <p className="mt-2 flex gap-2 text-sm text-slate-600">
            <FiInfo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            {t("payments.howText")}
          </p>
        </section>

        <section>
          <h2 className="mb-3 font-display text-base font-bold text-navy-800">{t("payments.history")}</h2>

          {!isAuthenticated && (
            <div className="rounded-2xl bg-white p-5 text-center shadow-soft">
              <p className="text-sm text-slate-600">{t("payments.loginPrompt")}</p>
              <button
                type="button"
                onClick={() => navigate("/login", { state: { from: { pathname: "/app/wallet" } } })}
                className="mt-4 rounded-full bg-orange-500 px-5 py-2 text-sm font-semibold text-white"
              >
                {t("payments.loginButton")}
              </button>
            </div>
          )}

          {isAuthenticated && loadError && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{t("payments.loadFailed")}</p>}

          {isAuthenticated && !loadError && payments === null && <p className="text-sm text-slate-500">{t("common.loading")}</p>}

          {isAuthenticated && !loadError && payments && payments.length === 0 && (
            <p className="rounded-2xl bg-white p-5 text-center text-sm text-slate-500 shadow-soft">
              {t("payments.empty")}
            </p>
          )}

          {isAuthenticated && !loadError && payments && payments.length > 0 && (
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-soft">
              {payments.map((b) => (
                <li key={b._id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium capitalize text-navy-800">{b.category}</p>
                    <p className="text-xs text-slate-500">
                      {b.paymentMethod ? `${t(`method.${b.paymentMethod}`)} · ` : ""}
                      {t(PAYMENT_KEY[b.paymentStatus] || "payment.pending")}
                    </p>
                  </div>
                  <span className="shrink-0 font-display font-semibold text-navy-800">
                    {b.totalAmount != null ? `₹${b.totalAmount}` : "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </MobileShell>
  );
}

export default MobileWallet;
