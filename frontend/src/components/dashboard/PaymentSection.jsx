import { useState } from "react";
import * as paymentService from "../../services/paymentService";
import { loadRazorpayScript } from "../../utils/loadRazorpayScript";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../mobile/i18n/useI18n";

function PaymentSection({ booking, onBookingUpdated, onRefresh, onlineAvailable = false }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  if (booking.status !== "completed" || !(booking.price > 0)) return null;

  const status = booking.paymentStatus || "pending";
  const settled = status === "paid" || status === "refunded";
  const choose = !settled && (!booking.paymentMethod || ["cancelled", "failed"].includes(status));
  const resume = !settled && booking.paymentMethod === "online" && status === "processing";

  // Only state returned by the API can confirm a payment or reopen a failed attempt.
  function syncPayment(payment) {
    onBookingUpdated({
      ...booking, paymentMethod: payment.paymentMethod, paymentStatus: payment.paymentStatus,
      paymentId: payment._id, totalAmount: payment.amount,
    }, payment);
  }

  async function start(method) {
    if (submitting || checking) return;
    setError("");
    setSubmitting(true);
    try {
      // A blocked script must not leave the booking locked to an online order.
      if (method === "online" && (!await loadRazorpayScript() || !window.Razorpay)) {
        throw new Error("Checkout unavailable");
      }
      const { payment, order } = await paymentService.createPayment({ bookingId: booking._id, paymentMethod: method });
      syncPayment(payment);
      if (method === "cash") {
        setSubmitting(false);
        return;
      }
      if (!order?.id || !order.key) throw new Error("Checkout unavailable");

      const checkout = new window.Razorpay({
        key: order.key, amount: order.amount, currency: order.currency, order_id: order.id,
        name: "KaamSetu", description: booking.category,
        prefill: { name: user?.name, contact: user?.phone },
        theme: { color: "#0f172a" },
        handler: async (response) => {
          setChecking(true);
          try {
            const { payment: verified } = await paymentService.verifyPayment({
              paymentId: payment._id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            syncPayment(verified);
            setChecking(false);
          } catch {
            // The gateway may already have captured the money. Never offer
            // another charge until the server confirms the outcome.
            setError(t("pay.unconfirmed"));
          } finally {
            setSubmitting(false);
          }
        },
        modal: { ondismiss: () => setSubmitting(false) },
      });
      checkout.on("payment.failed", () => {
        setError(t("pay.attemptFailed"));
        onRefresh?.();
      });
      checkout.open();
    } catch (err) {
      setError(err?.response?.data?.message || t("pay.startError"));
      setSubmitting(false);
    }
  }

  const button = "min-h-11 flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold disabled:opacity-50";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-600">{choose ? t("pay.amount") : t("payment." + status)}</span>
        <strong className="text-lg text-navy-800">₹{booking.totalAmount ?? booking.price}</strong>
      </div>
      {choose && status === "failed" && <p className="mt-2 text-sm text-red-700">{t("pay.attemptFailed")}</p>}
      {!settled && !checking && (choose || resume) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {choose && (
            <button type="button" onClick={() => start("cash")} disabled={submitting}
              className={button + " border border-slate-300 text-navy-800"}>{t("pay.cash")}</button>
          )}
          {onlineAvailable && (
            <button type="button" onClick={() => start("online")} disabled={submitting}
              className={button + " bg-navy-800 text-white"}>{resume ? t("pay.resume") : t("pay.online")}</button>
          )}
        </div>
      )}
      {booking.paymentMethod === "cash" && status === "pending" && (
        <p className="mt-2 text-sm text-slate-600">{t("pay.waitCash")}</p>
      )}
      {resume && !onlineAvailable && !error && <p role="status" className="mt-2 text-sm text-slate-700">{t("pay.unconfirmed")}</p>}
      {!settled && error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {!settled && onRefresh && !submitting && (checking || booking.paymentMethod || error) && (
        <button type="button" onClick={onRefresh} className="mt-2 py-2 text-sm font-semibold text-navy-800 underline">
          {t("pay.check")}
        </button>
      )}
    </div>
  );
}

export default PaymentSection;
