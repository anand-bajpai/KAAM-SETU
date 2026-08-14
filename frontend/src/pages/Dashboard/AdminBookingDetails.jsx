import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import DashboardShell from "./DashboardShell";
import WorkerCard from "../../components/workers/WorkerCard";
import * as adminBookingService from "../../services/adminBookingService";
import { BOOKING_STATUS_BADGE, BOOKING_STATUS_LABEL, formatScheduledFor } from "../../components/dashboard/bookingStatus";

const TERMINAL_STATUSES = ["completed", "cancelled", "rejected"];

function AdminBookingDetails() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageBookings = isSuperAdmin || permissions.includes("manage_bookings");

  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [matchingWorkers, setMatchingWorkers] = useState(null);
  const [matchingLoading, setMatchingLoading] = useState(false);
  const [matchingError, setMatchingError] = useState("");
  const [showMatching, setShowMatching] = useState(false);

  const [confirmingWorker, setConfirmingWorker] = useState(null); // worker object pending confirmation
  const [assigning, setAssigning] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { booking: b } = await adminBookingService.getAdminBooking(bookingId);
      setBooking(b);
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load this booking.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageBookings) load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageBookings, bookingId]);

  const isTerminal = booking && TERMINAL_STATUSES.includes(booking.status);
  const hasExistingWorker = Boolean(booking?.worker?._id || booking?.worker);

  const handleFindWorkers = async () => {
    setShowMatching(true);
    setMatchingLoading(true);
    setMatchingError("");
    try {
      const { workers } = await adminBookingService.getMatchingWorkers(bookingId);
      setMatchingWorkers(workers || []);
    } catch (err) {
      setMatchingError(err?.response?.data?.message || "Could not find matching workers.");
    } finally {
      setMatchingLoading(false);
    }
  };

  const requestAssign = (worker) => {
    setActionError("");
    setActionMessage("");
    setConfirmingWorker(worker);
  };

  const confirmAssign = async () => {
    if (!confirmingWorker) return;
    setAssigning(true);
    setActionError("");
    try {
      const workerId = confirmingWorker.id || confirmingWorker._id;
      const { message, booking: updated } = await adminBookingService.assignWorker(bookingId, workerId);
      setBooking(updated);
      setActionMessage(message || "Worker assigned.");
      setConfirmingWorker(null);
      setShowMatching(false);
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not assign this worker.");
    } finally {
      setAssigning(false);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    setActionError("");
    try {
      const { booking: updated } = await adminBookingService.cancelBooking(bookingId, cancelReason.trim() || undefined);
      setBooking(updated);
      setActionMessage("Booking cancelled.");
      setShowCancelConfirm(false);
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not cancel this booking.");
    } finally {
      setCancelling(false);
    }
  };

  if (!canManageBookings) {
    return (
      <DashboardShell title="Booking details">
        <p className="text-sm text-slate-500">
          You need the &quot;manage_bookings&quot; permission to view booking operations.
        </p>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell title="Booking details">
      <Link to="/admin/bookings" className="mb-4 inline-block text-sm text-slate-500 hover:text-slate-800">
        ← Back to bookings
      </Link>

      {loading && <p className="text-sm text-slate-500">Loading booking…</p>}
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}

      {booking && (
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold capitalize text-slate-900">
                {booking.category} · {booking.city}
              </h2>
              <span className={`rounded-full px-3 py-1 text-xs font-medium ${BOOKING_STATUS_BADGE[booking.status] || ""}`}>
                {BOOKING_STATUS_LABEL[booking.status] || booking.status}
              </span>
            </div>

            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Booking ID</dt>
                <dd className="break-all text-slate-800">{booking._id}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Scheduled for</dt>
                <dd className="text-slate-800">{formatScheduledFor(booking.scheduledFor)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Customer</dt>
                <dd className="text-slate-800">
                  {booking.user?.name || "—"} {booking.user?.phone ? `· ${booking.user.phone}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Worker</dt>
                <dd className="text-slate-800">
                  {booking.worker?.name || "Unassigned"} {booking.worker?.phone ? `· ${booking.worker.phone}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Address</dt>
                <dd className="text-slate-800">{booking.address}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Payment</dt>
                <dd className="text-slate-800">
                  {booking.paymentStatus} {booking.paymentMethod ? `· ${booking.paymentMethod}` : ""}{" "}
                  {typeof booking.totalAmount === "number" ? `· ₹${booking.totalAmount}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Created</dt>
                <dd className="text-slate-800">{new Date(booking.createdAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Last updated</dt>
                <dd className="text-slate-800">{new Date(booking.updatedAt).toLocaleString()}</dd>
              </div>
            </dl>

            {booking.description && (
              <p className="mt-3 text-sm text-slate-600">{booking.description}</p>
            )}
          </div>

          {actionMessage && <p className="text-sm text-green-600">{actionMessage}</p>}
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}

          {isTerminal ? (
            <p className="text-sm text-slate-500">
              This booking is in a final state (&quot;{booking.status}&quot;) — worker assignment and
              cancellation are no longer available.
            </p>
          ) : (
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">
                  {hasExistingWorker ? "Reassign worker" : "Find worker"}
                </h3>
                <button
                  type="button"
                  onClick={handleFindWorkers}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  {hasExistingWorker ? "Find another worker" : "Find worker"}
                </button>
              </div>

              {showMatching && (
                <>
                  {matchingLoading && <p className="text-sm text-slate-500">Finding workers…</p>}
                  {matchingError && <p className="text-sm text-red-600">{matchingError}</p>}
                  {!matchingLoading && !matchingError && matchingWorkers?.length === 0 && (
                    <p className="text-sm text-slate-500">No matching workers found for this service/city right now.</p>
                  )}
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(matchingWorkers || []).map((w) => (
                      <WorkerCard key={w.id} worker={w} onBook={requestAssign} />
                    ))}
                  </div>
                </>
              )}

              <div className="mt-6 border-t border-slate-100 pt-4">
                <h3 className="mb-2 font-semibold text-slate-900">Cancel booking</h3>
                {!showCancelConfirm ? (
                  <button
                    type="button"
                    onClick={() => setShowCancelConfirm(true)}
                    className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    Cancel this booking
                  </button>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm text-slate-600">
                      Are you sure you want to cancel this booking? This does not change any payment
                      already made — refunds, if needed, are handled separately.
                    </p>
                    <input
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Reason (optional)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={handleCancel}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        {cancelling ? "Cancelling…" : "Confirm cancel"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCancelConfirm(false)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                      >
                        Keep booking
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {confirmingWorker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-5 shadow-lg">
            <h3 className="mb-2 text-base font-semibold text-slate-900">
              {hasExistingWorker ? "Reassign this booking?" : "Assign this worker?"}
            </h3>
            <p className="mb-4 text-sm text-slate-600">
              {hasExistingWorker
                ? `Are you sure you want to reassign this booking from ${booking?.worker?.name || "the current worker"} to ${confirmingWorker.name}?`
                : `Assign ${confirmingWorker.name} to this booking?`}
            </p>
            {actionError && <p className="mb-3 text-sm text-red-600">{actionError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmingWorker(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={assigning}
                onClick={confirmAssign}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {assigning ? "Assigning…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}

      {!booking && !loading && !loadError && (
        <button
          type="button"
          onClick={() => navigate("/admin/bookings")}
          className="mt-4 text-sm text-slate-500 underline"
        >
          Back to bookings
        </button>
      )}
    </DashboardShell>
  );
}

export default AdminBookingDetails;
