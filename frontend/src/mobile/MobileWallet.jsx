import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiCreditCard, FiInfo } from "react-icons/fi";
import MobileShell from "./MobileShell";
import { useAuth } from "../context/AuthContext";
import * as bookingService from "../services/bookingService";

const PAYMENT_LABEL = {
  pending: "Pending",
  processing: "Processing",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

/**
 * Wallet tab. There is no stored-balance feature on the backend yet, so this
 * screen shows what the customer actually has: payments tied to their bookings.
 */
function MobileWallet() {
  const { isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();
  const [payments, setPayments] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let cancelled = false;
    bookingService
      .listMyBookings()
      .then(({ bookings }) => {
        if (cancelled) return;
        const withAmount = (bookings || []).filter((b) => b.totalAmount != null || b.paymentStatus);
        setPayments(withAmount);
      })
      .catch(() => !cancelled && setPayments([]));
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (loading) return null;

  return (
    <MobileShell nav>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <h1 className="font-display text-lg font-bold text-navy-800">Wallet</h1>
      </header>

      <div className="flex-1 space-y-5 px-4 py-4">
        <section className="rounded-3xl bg-gradient-to-br from-navy-800 to-navy-700 p-5 text-white shadow-card">
          <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-navy-200">
            <FiCreditCard className="h-4 w-4" aria-hidden="true" /> Wallet balance
          </p>
          <p className="mt-2 font-display text-3xl font-extrabold">₹0</p>
          <p className="mt-3 flex gap-2 text-xs text-navy-100">
            <FiInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Kaam poora hone ke baad hi payment hota hai. Cash ya online, dono options hain.
          </p>
        </section>

        <section>
          <h2 className="mb-3 font-display text-base font-bold text-navy-800">Payment history</h2>

          {!isAuthenticated && (
            <div className="rounded-2xl bg-white p-5 text-center shadow-soft">
              <p className="text-sm text-slate-600">Payment history dekhne ke liye login karein.</p>
              <button
                type="button"
                onClick={() => navigate("/login", { state: { from: { pathname: "/app/wallet" } } })}
                className="mt-4 rounded-full bg-orange-500 px-5 py-2 text-sm font-semibold text-white"
              >
                Login karein
              </button>
            </div>
          )}

          {isAuthenticated && payments === null && <p className="text-sm text-slate-500">Load ho raha hai…</p>}

          {isAuthenticated && payments && payments.length === 0 && (
            <p className="rounded-2xl bg-white p-5 text-center text-sm text-slate-500 shadow-soft">
              Abhi koi payment nahi hua hai.
            </p>
          )}

          {isAuthenticated && payments && payments.length > 0 && (
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-soft">
              {payments.map((b) => (
                <li key={b._id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium capitalize text-navy-800">{b.category}</p>
                    <p className="text-xs text-slate-500">
                      {b.paymentMethod ? `${b.paymentMethod} · ` : ""}
                      {PAYMENT_LABEL[b.paymentStatus] || "Pending"}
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
