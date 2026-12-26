import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FiPhone, FiCheck, FiAlertCircle, FiMail, FiHelpCircle } from "react-icons/fi";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import { useSocket } from "../context/SocketContext";
import { SOCKET_EVENTS } from "../constants/socketEvents";
import PaymentSection from "../components/dashboard/PaymentSection";
import ReviewForm from "../components/reviews/ReviewForm";
import * as bookingService from "../services/bookingService";
import * as paymentService from "../services/paymentService";
import * as reviewService from "../services/reviewService";
import { BOOKING_STATUS_BADGE } from "../components/dashboard/bookingStatus";
import { useI18n } from "./i18n/useI18n";
import { CONTACT } from "../constants";

// Mirrors the backend rule (booking.controller.js cancelBooking). The server enforces it on every request.
const CANCELLABLE_STATUSES = ["pending", "accepted"];
// Happy-path order of the booking state machine (see models/Booking.js).
const PROGRESS = [
  { key: "pending", label: "progress.requested" },
  { key: "accepted", label: "progress.accepted" },
  { key: "in_progress", label: "progress.started" },
  { key: "completed", label: "progress.completed" },
];

function formatDateTime(value, locale = "en-IN") {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * The backend stores a date with no time when the customer gives none, which reads as 12:00 AM.
 * Midnight is treated as "time not given" so the screen does not show a false appointment time.
 */
function formatPreferredTime(value, t, locale = "en-IN") {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const dateOnly = d.toLocaleDateString(locale, { dateStyle: "medium" });
  if (d.getHours() === 0 && d.getMinutes() === 0) return t("when.tbc", { date: dateOnly });
  return d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-3 px-4 py-3 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-navy-800">{children}</dd>
    </div>
  );
}

/**
 * Mobile booking detail for the customer who owns the booking. Same data and
 * actions as the desktop page: status and progress, payments, a review form
 * for completed jobs, and cancel for pending or accepted bookings. Ownership
 * is enforced by GET /bookings/:id on the server.
 */
function MobileBookingDetail() {
  const { bookingId } = useParams();
  const { socket } = useSocket();
  const [historyFailed, setHistoryFailed] = useState(false);
  const [onlineAvailable, setOnlineAvailable] = useState(false);
  const { t, locale } = useI18n();
  const [booking, setBooking] = useState(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState("");
  const [reviewed, setReviewed] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setBooking(null);
    setPayments([]);
    setOnlineAvailable(false);
    setHistoryFailed(false);
    setReviewed(null);
    setActionError("");
    setError("");
    setFailed(false);
    bookingService
      .getBookingById(bookingId)
      .then(async ({ booking: b }) => {
        if (cancelled) return;
        setBooking(b);
        try {
          const res = await paymentService.getPaymentsForBooking(bookingId);
          if (!cancelled) {
            setPayments(res.payments || []);
            setOnlineAvailable(res.onlineAvailable === true);
          }
        } catch {
          if (!cancelled) setHistoryFailed(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.response?.data?.message || "");
          setFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, reloadKey]);

  useEffect(() => {
    if (!booking || booking.status !== "completed") return undefined;
    let cancelled = false;
    reviewService
      .getMyReviews({ limit: 100 })
      .then((res) => {
        if (cancelled) return;
        const ids = (res?.reviews || []).map((r) => String(r.booking?._id ?? r.booking));
        setReviewed(ids.includes(String(booking._id)));
      })
      .catch(() => {
        // If the check fails, show the form anyway: the server rejects a duplicate review.
        if (!cancelled) setReviewed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [booking]);

  useEffect(() => {
    if (!socket) return undefined;
    const events = [SOCKET_EVENTS.BOOKING_ACCEPTED, SOCKET_EVENTS.BOOKING_STARTED,
      SOCKET_EVENTS.BOOKING_CANCELLED, SOCKET_EVENTS.BOOKING_REJECTED, SOCKET_EVENTS.BOOKING_COMPLETED,
      SOCKET_EVENTS.PAYMENT_SUCCESS, SOCKET_EVENTS.PAYMENT_FAILED, SOCKET_EVENTS.PAYMENT_CASH_COLLECTED];
    const refresh = (data) => {
      if (String(data?.bookingId) === bookingId) setReloadKey(k => k + 1);
    };
    events.forEach(event => socket.on(event, refresh));
    return () => events.forEach(event => socket.off(event, refresh));
  }, [socket, bookingId]);

  const canCancel = CANCELLABLE_STATUSES.includes(booking?.status);
  const supportPhoneHref = `tel:${CONTACT.supportPhone.replace(/[^\d+]/g, "")}`;
  const worker = booking?.worker;

  const handleCancel = async () => {
    if (!booking || !window.confirm(t("detail.cancelConfirm"))) return;
    setActionError("");
    setCancelling(true);
    try {
      const res = await bookingService.cancelBooking(booking._id);
      setBooking(res.booking);
    } catch (err) {
      setActionError(err?.response?.data?.message || t("detail.cancelFailed"));
    } finally {
      setCancelling(false);
    }
  };

  const statusIndex = PROGRESS.findIndex((s) => s.key === booking?.status);
  const isTerminal = booking && ["rejected", "cancelled"].includes(booking.status);

  return (
    <MobileShell>
      <TopBar title={t("detail.bookingTitle")} fallback="/app/bookings" />

      <div className="flex-1 space-y-6 px-4 pb-10 pt-4">
        {loading && <p className="py-10 text-center text-sm text-slate-500" role="status">{t("detail.loading")}</p>}

        {failed && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <FiAlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{error || t("detail.loadFailed")}</span>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="shrink-0 font-semibold underline"
            >
              {t("common.retry")}
            </button>
          </div>
        )}

        {booking && (
          <>
            <section className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="font-display text-xl font-bold capitalize leading-7 text-navy-800">{booking.category}</h1>
                <p className="mt-1 text-xs text-slate-500">
                  {t("detail.reference")} <span className="break-all font-mono text-navy-800">{String(booking._id)}</span>
                </p>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${BOOKING_STATUS_BADGE[booking.status] || ""}`}>
                {t(`status.${booking.status}`)}
              </span>
            </section>

            {!isTerminal && (
              <ol className="rounded-xl border border-slate-200 bg-white p-4" aria-label={t("detail.progressAria")}>
                {PROGRESS.map((step, i) => {
                  const done = statusIndex >= i;
                  return (
                    <li key={step.key} className="flex items-center gap-3 py-1.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          done ? "bg-navy-800 text-white" : "border border-slate-300 text-slate-400"
                        }`}
                      >
                        {done ? <FiCheck className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
                      </span>
                      <span className={`text-sm ${done ? "font-semibold text-navy-800" : "text-slate-500"}`}>{t(step.label)}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            <dl className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <Row label={t("detail.description")}>{booking.description || "—"}</Row>
              <Row label={t("detail.address")}>
                {booking.address}, {booking.city}
              </Row>
              <Row label={t("detail.preferredTime")}>{formatPreferredTime(booking.scheduledFor, t, locale)}</Row>
              <Row label={t("detail.pro")}>
                {worker?.name || t("detail.autoMatched")}
                {worker?.phone && (
                  <a href={`tel:${worker.phone}`} className="mt-1 flex items-center gap-1.5 text-orange-600">
                    <FiPhone className="h-3.5 w-3.5" aria-hidden="true" /> {worker.phone}
                  </a>
                )}
              </Row>
              {booking.price != null && <Row label={t("detail.price")}>₹{booking.price}</Row>}
              {booking.statusReason && <Row label={t("detail.reason")}>{booking.statusReason}</Row>}
              <Row label={t("detail.requestedOn")}>{formatDateTime(booking.createdAt, locale)}</Row>
              {booking.completedAt && <Row label={t("detail.completedOn")}>{formatDateTime(booking.completedAt, locale)}</Row>}
            </dl>

            <section aria-labelledby="payment-heading">
              <h2 id="payment-heading" className="mb-3 font-display text-base font-bold text-navy-800">
                {t("detail.payment")}
              </h2>
              {historyFailed ? (
                <p role="alert" className="text-sm text-red-700">
                  {t("pay.historyError")}{" "}
                  <button type="button" className="underline" onClick={() => setReloadKey(k => k + 1)}>{t("common.retry")}</button>
                </p>
              ) : !loading && booking.status === "completed" && booking.price > 0 ? (
                <PaymentSection
                  key={bookingId}
                  booking={booking}
                  onlineAvailable={onlineAvailable}
                  onRefresh={() => setReloadKey(k => k + 1)}
                  onBookingUpdated={(updated, payment) => {
                    setBooking(current => current?._id === updated._id ? updated : current);
                    setPayments(previous => [payment, ...previous.filter(p => p._id !== payment._id)]);
                  }}
                />
              ) : !loading && payments.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
                  {booking.status === "completed" ? t("detail.noPaymentYet") : t("detail.paymentLater")}
                </p>
              ) : null}
              {payments.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {payments.map((p) => (
                    <li key={p._id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
                      <span className="text-navy-800">
                        ₹{p.amount} · {t(`pay.method.${p.paymentMethod}`)}
                      </span>
                      <span className="text-xs font-medium capitalize text-slate-600">
                        {t(`payment.${p.paymentStatus}`)}
                        {p.paidAt ? ` · ${formatDateTime(p.paidAt, locale)}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {booking.status === "completed" && (
              <section aria-labelledby="review-heading">
                <h2 id="review-heading" className="mb-3 font-display text-base font-bold text-navy-800">
                  {t("detail.yourReview")}
                </h2>
                {reviewed === null && <p className="text-sm text-slate-500">{t("detail.checkingReview")}</p>}
                {reviewed === true && <p className="text-sm text-slate-700">{t("detail.reviewed")}</p>}
                {reviewed === false && <ReviewForm bookingId={booking._id} onSubmitted={() => setReviewed(true)} />}
              </section>
            )}

            <div className="space-y-4 border-t border-slate-200 pt-5">
              {canCancel && (
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={cancelling}
                  className="w-full rounded-xl border border-red-300 py-3 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {cancelling ? t("detail.cancelling") : t("detail.cancel")}
                </button>
              )}
              {canCancel && (
                <p className="text-xs text-slate-500">{t("detail.cancelHint")}</p>
              )}
              {booking.status === "in_progress" && (
                <p className="text-xs text-slate-500">{t("detail.inProgressNote")}</p>
              )}
              {actionError && (
                <p role="alert" className="text-sm text-red-600">
                  {actionError}
                </p>
              )}

              <section aria-labelledby="support-heading" className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 id="support-heading" className="flex items-center gap-2 font-display text-sm font-bold text-navy-800">
                  <FiHelpCircle className="h-4 w-4" aria-hidden="true" /> {t("detail.helpTitle")}
                </h2>
                <div className="mt-3 grid gap-2 text-sm">
                  <a href={supportPhoneHref} className="flex min-h-[2.75rem] items-center gap-2 font-semibold text-orange-600">
                    <FiPhone className="h-4 w-4" aria-hidden="true" /> {CONTACT.supportPhone}
                  </a>
                  <a href={`mailto:${CONTACT.supportEmail}?subject=${encodeURIComponent(`Booking ${booking._id}`)}`} className="flex min-h-[2.75rem] items-center gap-2 break-all font-semibold text-orange-600">
                    <FiMail className="h-4 w-4 shrink-0" aria-hidden="true" /> {CONTACT.supportEmail}
                  </a>
                </div>
              </section>

              <Link to="/complaints" className="block text-center text-sm font-semibold text-navy-800 underline">
                {t("detail.complaints")}
              </Link>
            </div>
          </>
        )}
      </div>
    </MobileShell>
  );
}

export default MobileBookingDetail;
