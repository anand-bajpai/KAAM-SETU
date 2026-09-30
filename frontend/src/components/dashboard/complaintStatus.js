/**
 * PHASE 9C — shared display helpers for complaint category/priority/
 * status, mirroring backend/src/models/Complaint.js's enums exactly.
 * Same pattern as components/dashboard/bookingStatus.js.
 */

export const COMPLAINT_CATEGORIES = ["booking", "worker", "service", "payment", "technical", "other"];
export const COMPLAINT_PRIORITIES = ["low", "medium", "high", "urgent"];
export const COMPLAINT_STATUSES = ["open", "in_review", "waiting_for_user", "waiting_for_worker", "resolved", "closed"];

export const COMPLAINT_STATUS_LABEL = {
  open: "Open",
  in_review: "In review",
  waiting_for_user: "Waiting on you",
  waiting_for_worker: "Waiting on worker",
  resolved: "Resolved",
  closed: "Closed",
};

export const COMPLAINT_STATUS_BADGE = {
  open: "bg-amber-100 text-amber-800",
  in_review: "bg-blue-100 text-blue-800",
  waiting_for_user: "bg-purple-100 text-purple-800",
  waiting_for_worker: "bg-purple-100 text-purple-800",
  resolved: "bg-green-100 text-green-800",
  closed: "bg-slate-200 text-slate-700",
};

export const COMPLAINT_PRIORITY_BADGE = {
  low: "bg-slate-100 text-slate-600",
  medium: "bg-blue-100 text-blue-700",
  high: "bg-orange-100 text-orange-800",
  urgent: "bg-red-100 text-red-800",
};

// Mirrors backend STATUS_TRANSITIONS in services/complaint.service.js —
// used only to decide which buttons to show; the backend remains the
// source of truth and re-validates every transition itself.
export const NEXT_STATUS_OPTIONS = {
  open: ["in_review"],
  in_review: ["waiting_for_user", "waiting_for_worker"],
  waiting_for_user: ["in_review"],
  waiting_for_worker: ["in_review"],
  resolved: ["closed"],
  closed: [],
};

export const RESOLVABLE_STATUSES = ["in_review", "waiting_for_user", "waiting_for_worker"];

/** Chart colours, one per complaint status. */
export const COMPLAINT_STATUS_COLOR = {
  open: "#F59E0B",
  in_review: "#3B82F6",
  waiting_for_user: "#8B5CF6",
  waiting_for_worker: "#A78BFA",
  resolved: "#22C55E",
  closed: "#94A3B8",
};
