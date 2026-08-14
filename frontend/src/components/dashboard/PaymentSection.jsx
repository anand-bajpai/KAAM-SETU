import { useState } from "react";
import * as paymentService from "../../services/paymentService";
import { loadRazorpayScript } from "../../utils/loadRazorpayScript";
import { useAuth } from "../../context/AuthContext";

const PAYMENT_STATUS_LABEL = {
  pending: "Pending",
  processing: "Processing",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

const PAYMENT_STATUS_BADGE = {
  pending: "bg-amber-100 text-amber-800",
  processing: "bg-blue-100 text-blue-800",
  paid: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-slate-200 text-slate-600",
  refunded: "bg-slate-200 text-slate-600",
};

/**
 * Payment method selection + status display for a single COMPLETED
 * booking. Only rendered once a booking is completed and priced —
 * see spec section 18: payment always follows completion, for both
 * cash and online.
 *
 * Amount is never entered here — it's whatever the backend derived
 * from booking.price when the Payment record was created; this
 * component only ever displays it back.
 */
function PaymentSection({ booking, onBookingUpdated }) {
  const { user } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (booking.status !== "completed") return null;

  const paymentMethod = booking.paymentMethod;
  const paymentStatus = booking.paymentStatus || "pending";

  const patchBooking = (patch) => onBookingUpdated({ ...booking, ...patch });

  const handleCash = async () => {
    setError("");
    setSubmitting(true);
    try {
      const { payment } = await paymentService.createPayment({
        bookingId: booking._id,
        paymentMethod: "cash",
      });
      patchBooking({
        paymentMethod: "cash",
        paymentStatus: payment.paymentStatus,
        paymentId: payment._id,
        totalAmount: payment.amount,
      });
    } catch (err) {
      setError(err?.response?.data?.message || "Could not start cash payment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOnline = async () => {
    setError("");
    setSubmitting(true);
    try {
      const { payment, order } = await paymentService.createPayment({
        bookingId: booking._id,
        paymentMethod: "online",
      });

      patchBooking({
        paymentMethod: "online",
        paymentStatus: payment.paymentStatus, // "processing"
        paymentId: payment._id,
        totalAmount: payment.amount,
      });

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        setError("Could not load the payment gateway. Please try again.");
        setSubmitting(false);
        return;
      }

      const checkout = new window.Razorpay({
        key: order.key,
        amount: order.amount,
        currency: order.currency,
        order_id: order.id,
        name: "KaamSetu",
        description: `Payment for ${booking.category} service`,
        prefill: { name: user?.name, contact: user?.phone },
        theme: { color: "#0f172a" },
        handler: async (response) => {
          try {
            const { payment: verified } = await paymentService.verifyPayment({
              paymentId: payment._id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            patchBooking({ paymentStatus: verified.paymentStatus });
          } catch (err) {
            setError(err?.response?.data?.message || "Payment verification failed.");
            patchBooking({ paymentStatus: "failed" });
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => setSubmitting(false),
        },
      });

      checkout.on("payment.failed", () => {
        setError("Payment failed. You can try again.");
        patchBooking({ paymentStatus: "failed" });
        setSubmitting(false);
      });

      checkout.open();
    } catch (err) {
      setError(err?.response?.data?.message || "Could not start online payment.");
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium text-slate-700">Payment</p>
        {booking.totalAmount != null && (
          <p className="text-sm text-slate-600">₹{booking.totalAmount}</p>
        )}
      </div>

      {!paymentMethod || paymentStatus === "failed" ? (
        <div>
          {paymentStatus === "failed" && (
            <p className="mb-2 text-xs text-red-600">
              {paymentMethod === "online" ? "Online payment failed." : "Payment failed."} Choose a method to try again.
            </p>
          )}
          <div className="flex gap-2">
            <button
              onClick={handleCash}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              Pay with Cash
            </button>
            <button
              onClick={handleOnline}
              disabled={submitting}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? "…" : "Pay Online"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${PAYMENT_STATUS_BADGE[paymentStatus] || ""}`}
          >
            {PAYMENT_STATUS_LABEL[paymentStatus] || paymentStatus}
          </span>
          <span className="text-xs text-slate-500 capitalize">via {paymentMethod}</span>

          {paymentMethod === "cash" && paymentStatus === "pending" && (
            <span className="text-xs text-slate-500">You will pay the worker directly after the service.</span>
          )}

          {paymentMethod === "online" && paymentStatus === "processing" && (
            <button
              onClick={handleOnline}
              disabled={submitting}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? "…" : "Complete payment"}
            </button>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export default PaymentSection;
