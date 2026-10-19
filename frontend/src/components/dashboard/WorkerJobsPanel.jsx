import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import * as bookingService from "../../services/bookingService";
import * as paymentService from "../../services/paymentService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import { BOOKING_STATUS_BADGE, BOOKING_STATUS_LABEL, formatScheduledFor } from "./bookingStatus";

const TABS = [
  { key: "", label: "All" },
  { key: "pending", label: "New requests" },
  { key: "accepted", label: "Accepted" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "rejected", label: "Rejected" },
];

// Mirrors the backend booking state machine (Booking.js / booking.controller.js):
// pending -> accepted -> in_progress -> completed, plus pending -> rejected.
const NEXT_ACTION = {
  pending: [
    { key: "accept", label: "Accept", tone: "green" },
    { key: "reject", label: "Reject", tone: "red" },
  ],
  accepted: [{ key: "start", label: "Start job", tone: "blue" }],
  in_progress: [{ key: "complete", label: "Mark complete", tone: "green" }],
};

const TONE_CLASSES = {
  green: "bg-green-600 hover:bg-green-700",
  red: "bg-red-600 hover:bg-red-700",
  blue: "bg-blue-600 hover:bg-blue-700",
};

// Mirrors backend/src/utils/bookingPrice.js MAX_BOOKING_PRICE — UX only,
// the server is the authority and re-validates.
const MAX_PRICE = 100000;

const ACTION_FN = {
  accept: bookingService.acceptBooking,
  reject: bookingService.rejectBooking,
  start: bookingService.startBooking,
  complete: bookingService.completeBooking,
};

/**
 * Only relevant for an approved worker — a worker who isn't approved
 * can't act on jobs anyway (backend re-checks verificationStatus on
 * accept/start), so we just explain why instead of showing dead buttons.
 */
function WorkerJobsPanel({ isApproved }) {
  const { socket } = useSocket();
  const [statusTab, setStatusTab] = useState("pending");
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actioningId, setActioningId] = useState(null);
  // Completing a job requires the worker to enter the final price first
  // (the server rejects completion without one and derives the payable
  // amount from it). `pricingId` is the booking whose price form is open.
  const [pricingId, setPricingId] = useState(null);
  const [priceInput, setPriceInput] = useState("");

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { bookings: list } = await bookingService.listAssignedBookings(statusTab || undefined);
      setBookings(list || []);
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load jobs.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusTab]);

  // Real-time: a new job request or a customer cancellation should show
  // up without the worker manually switching tabs/refreshing.
  useEffect(() => {
    if (!socket) return undefined;

    const handleJobUpdate = () => load();
    socket.on(SOCKET_EVENTS.BOOKING_NEW, handleJobUpdate);
    socket.on(SOCKET_EVENTS.BOOKING_CANCELLED, handleJobUpdate);

    return () => {
      socket.off(SOCKET_EVENTS.BOOKING_NEW, handleJobUpdate);
      socket.off(SOCKET_EVENTS.BOOKING_CANCELLED, handleJobUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, statusTab]);

  const handleAction = async (id, actionKey) => {
    setActionError("");
    setActioningId(id);
    try {
      const { booking } = await ACTION_FN[actionKey](id);
      setBookings((prev) => prev.map((b) => (b._id === id ? booking : b)));
    } catch (err) {
      setActionError(err?.response?.data?.message || "Action failed.");
    } finally {
      setActioningId(null);
    }
  };

  const handleCompleteWithPrice = async (id) => {
    const trimmed = priceInput.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed) || Number(trimmed) <= 0) {
      setActionError("Enter a valid final price greater than 0 (up to 2 decimal places).");
      return;
    }
    if (Number(trimmed) > MAX_PRICE) {
      setActionError(`Price cannot exceed ₹${MAX_PRICE}.`);
      return;
    }

    setActionError("");
    setActioningId(id);
    try {
      const { booking } = await bookingService.completeBooking(id, Number(trimmed));
      setBookings((prev) => prev.map((b) => (b._id === id ? booking : b)));
      setPricingId(null);
      setPriceInput("");
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not complete the job.");
    } finally {
      setActioningId(null);
    }
  };

  // Cash collection is a payment action, not a booking-status action —
  // kept separate from ACTION_FN/handleAction above since it patches
  // paymentStatus on the booking rather than transitioning booking.status.
  const handleCollectCash = async (booking) => {
    setActionError("");
    setActioningId(booking._id);
    try {
      const { payment } = await paymentService.markCashCollected(booking.paymentId);
      setBookings((prev) =>
        prev.map((b) => (b._id === booking._id ? { ...b, paymentStatus: payment.paymentStatus } : b))
      );
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not mark cash as collected.");
    } finally {
      setActioningId(null);
    }
  };

  const emptyMessage = useMemo(() => {
    if (statusTab === "pending") return "No new job requests right now.";
    return "No jobs in this state.";
  }, [statusTab]);

  return (
    <div>
      {!isApproved && (
        <p className="mb-4 text-sm text-slate-500">
          You'll see and be able to act on jobs once your profile is approved.
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button
            key={tab.key || "all"}
            onClick={() => setStatusTab(tab.key)}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              statusTab === tab.key
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 text-slate-600 hover:border-slate-400"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-slate-500">Loading…</p>}
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}
      {actionError && <p className="mb-2 text-sm text-red-600">{actionError}</p>}

      {!loading && !loadError && bookings.length === 0 && (
        <p className="text-sm text-slate-500">{emptyMessage}</p>
      )}

      <ul className="space-y-3">
        {bookings.map((b) => {
          const actions = isApproved ? NEXT_ACTION[b.status] || [] : [];
          const canCollectCash =
            isApproved &&
            b.status === "completed" &&
            b.paymentMethod === "cash" &&
            b.paymentStatus === "pending" &&
            b.paymentId;

          return (
            <li key={b._id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium capitalize text-slate-900">{b.category}</p>
                  <p className="text-sm text-slate-600">{b.description}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {b.addressVisible === false ? `${b.city} · full address shared when you accept` : `${b.address}, ${b.city}`}
                  </p>
                  <p className="text-xs text-slate-400">{formatScheduledFor(b.scheduledFor)}</p>
                  {b.user?.name && (
                    <p className="mt-1 text-xs text-slate-500">
                      Customer: {b.user.name} {b.user.phone ? `· ${b.user.phone}` : ""}
                    </p>
                  )}
                  {b.status === "completed" && b.paymentMethod && (
                    <p className="mt-1 text-xs text-slate-500">
                      Payment: <span className="capitalize">{b.paymentMethod}</span> ·{" "}
                      <span className="capitalize">{b.paymentStatus}</span>
                      {b.totalAmount != null ? ` · ₹${b.totalAmount}` : ""}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${BOOKING_STATUS_BADGE[b.status] || ""}`}
                  >
                    {BOOKING_STATUS_LABEL[b.status] || b.status}
                  </span>

                  <Link to={`/bookings/${b._id}`} className="text-xs font-medium text-slate-600 underline">
                    View details
                  </Link>

                  <div className="flex gap-2">
                    {actions.map((action) => (
                      <button
                        key={action.key}
                        disabled={actioningId === b._id}
                        onClick={() => {
                          if (action.key === "complete") {
                            setActionError("");
                            setPriceInput("");
                            setPricingId(b._id);
                          } else {
                            handleAction(b._id, action.key);
                          }
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium text-white transition disabled:opacity-60 ${
                          TONE_CLASSES[action.tone]
                        }`}
                      >
                        {actioningId === b._id ? "…" : action.label}
                      </button>
                    ))}

                    {pricingId === b._id && b.status === "in_progress" && (
                      <div className="flex items-center gap-2">
                        <label htmlFor={`price-${b._id}`} className="sr-only">
                          Final price in rupees
                        </label>
                        <span className="text-sm text-slate-500">₹</span>
                        <input
                          id={`price-${b._id}`}
                          type="text"
                          inputMode="decimal"
                          value={priceInput}
                          onChange={(e) => setPriceInput(e.target.value)}
                          placeholder="Final price"
                          className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                        />
                        <button
                          disabled={actioningId === b._id}
                          onClick={() => handleCompleteWithPrice(b._id)}
                          className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
                        >
                          {actioningId === b._id ? "…" : "Confirm & complete"}
                        </button>
                        <button
                          disabled={actioningId === b._id}
                          onClick={() => {
                            setPricingId(null);
                            setPriceInput("");
                            setActionError("");
                          }}
                          className="text-xs text-slate-500 underline"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {canCollectCash && (
                      <button
                        disabled={actioningId === b._id}
                        onClick={() => handleCollectCash(b)}
                        className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-green-700 disabled:opacity-60"
                      >
                        {actioningId === b._id ? "…" : "Mark cash collected"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default WorkerJobsPanel;
