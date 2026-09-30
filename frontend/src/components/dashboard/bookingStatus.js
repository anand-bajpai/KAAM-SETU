/**
 * Shared booking-status presentation, mirroring the backend
 * BOOKING_STATUSES state machine (backend/src/models/Booking.js).
 * Kept in one place so every dashboard renders statuses consistently.
 */
export const BOOKING_STATUS_BADGE = {
  pending: "bg-amber-100 text-amber-800",
  accepted: "bg-blue-100 text-blue-800",
  rejected: "bg-red-100 text-red-800",
  in_progress: "bg-purple-100 text-purple-800",
  completed: "bg-green-100 text-green-800",
  cancelled: "bg-slate-200 text-slate-600",
};

export const BOOKING_STATUS_LABEL = {
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function formatScheduledFor(value) {
  if (!value) return "No preferred time given";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No preferred time given";
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Chart colours, one per booking status (used by donut / pipeline bar). */
export const BOOKING_STATUS_COLOR = {
  pending: "#F59E0B",
  accepted: "#3B82F6",
  rejected: "#EF4444",
  in_progress: "#8B5CF6",
  completed: "#22C55E",
  cancelled: "#94A3B8",
};
