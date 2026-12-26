import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiBriefcase, FiStar, FiAlertCircle, FiDollarSign, FiSend, FiEdit2, FiMail, FiPhone,
  FiMapPin, FiTool, FiAward, FiShield, FiCalendar, FiUser,
} from "react-icons/fi";
import * as bookingService from "../../services/bookingService";
import * as earningsService from "../../services/earningsService";
import * as complaintService from "../../services/complaintService";
import { Panel, Tabs } from "./ui";
import { formatMoney } from "./format";
import { BOOKING_STATUS_BADGE, BOOKING_STATUS_LABEL, formatScheduledFor } from "./bookingStatus";
import MyComplaintsPanel from "./MyComplaintsPanel";
import ReviewList from "../reviews/ReviewList";
import { cn } from "../../utils/cn";

const VERIFY_STYLE = {
  approved: "bg-emerald-100 text-emerald-700",
  pending: "bg-amber-100 text-amber-800",
  under_review: "bg-blue-100 text-blue-700",
  rejected: "bg-red-100 text-red-700",
  suspended: "bg-red-100 text-red-700",
};

const fmtDate = (v) =>
  v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

function initials(name) {
  return (name || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

function Info({ icon: Icon, label, children }) {
  if (children === undefined || children === null || children === "") return null;
  return (
    <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
      <Icon className="mt-0.5 shrink-0 text-orange-500" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <div className="break-words text-sm font-medium text-navy-800">{children}</div>
      </div>
    </div>
  );
}

function Chips({ items }) {
  if (!items?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <span key={i} className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-medium capitalize text-orange-700">
          {i.replace(/[-_]/g, " ")}
        </span>
      ))}
    </div>
  );
}

function RecordTile({ icon: Icon, label, value, tone, onClick, active }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-center gap-3 rounded-2xl border bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-card",
        active ? "border-orange-400 ring-2 ring-orange-200" : "border-slate-200"
      )}
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg", tone)}>
        <Icon aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-xl font-bold tabular-nums text-navy-800">{value}</span>
        <span className="block truncate text-xs text-slate-500">{label}</span>
      </span>
    </button>
  );
}

function JobHistory({ jobs }) {
  const [filter, setFilter] = useState("");
  const shown = filter ? jobs.filter((j) => j.status === filter) : jobs;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {["", "pending", "accepted", "in_progress", "completed", "cancelled", "rejected"].map((s) => (
          <button
            key={s || "all"}
            type="button"
            onClick={() => setFilter(s)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium",
              filter === s ? "bg-navy-800 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            {s ? BOOKING_STATUS_LABEL[s] : `All (${jobs.length})`}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">
          No jobs here yet.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((b) => (
            <li key={b._id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold capitalize text-navy-800">{b.category}</p>
                <p className="text-xs text-slate-500">
                  {b.user?.name ? `${b.user.name} · ` : ""}{b.city || ""} · {formatScheduledFor(b.scheduledFor || b.createdAt)}
                </p>
                {(b.totalAmount ?? b.price) != null && (
                  <p className="text-xs font-medium text-emerald-700">{formatMoney(b.totalAmount ?? b.price)}</p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", BOOKING_STATUS_BADGE[b.status])}>
                  {BOOKING_STATUS_LABEL[b.status] || b.status}
                </span>
                <Link to={`/bookings/${b._id}`} className="text-xs font-semibold text-orange-600 hover:underline">
                  Details
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One place for the worker's profile and every record tied to it. */
function WorkerProfileHub({ user }) {
  const navigate = useNavigate();
  const wp = user?.workerProfile || {};
  const status = wp.verificationStatus || "pending";
  const [tab, setTab] = useState("jobs");
  const [jobs, setJobs] = useState([]);
  const [earn, setEarn] = useState(null);
  const [payouts, setPayouts] = useState(null);
  const [complaints, setComplaints] = useState(null);

  useEffect(() => {
    const safe = (p, set) => p.then(set).catch(() => {});
    safe(bookingService.listAssignedBookings(), (d) => setJobs(d.bookings || []));
    safe(earningsService.getMyEarnings(), (d) => setEarn(d.earnings));
    safe(earningsService.getMyPayouts({ page: 1, limit: 1 }), (d) => setPayouts(d.pagination?.total ?? (d.payouts || []).length));
    safe(complaintService.getMyComplaints({}), (d) => setComplaints((d.complaints || []).length));
  }, []);

  const completed = useMemo(() => jobs.filter((j) => j.status === "completed").length, [jobs]);
  const photo = user?.profileImage || wp.profileImage;

  const TABS = [
    { id: "jobs", label: `Job history (${jobs.length})` },
    { id: "reviews", label: `Reviews (${wp.reviewCount ?? 0})` },
    { id: "complaints", label: `Complaints (${complaints ?? 0})` },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Identity */}
      <div className="flex flex-col gap-4 rounded-2xl bg-gradient-to-r from-navy-800 to-navy-600 p-5 text-white shadow-card sm:flex-row sm:items-center">
        {photo ? (
          <img src={photo} alt={user?.name} className="h-20 w-20 shrink-0 rounded-full border-4 border-white/30 object-cover" />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-4 border-white/30 bg-orange-500 font-display text-2xl font-bold">
            {initials(user?.name)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-xl font-bold !text-white">{user?.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
            <span className={cn("rounded-full px-2.5 py-0.5 font-semibold capitalize", VERIFY_STYLE[status])}>
              {status.replace("_", " ")}
            </span>
            <span className="flex items-center gap-1 text-white/90">
              <FiStar aria-hidden="true" className="text-amber-300" /> {wp.rating ?? 0} ({wp.reviewCount ?? 0} reviews)
            </span>
            <span className="text-white/80">Member since {fmtDate(user?.createdAt)}</span>
          </div>
        </div>
        <Link
          to="/account/profile"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600"
        >
          <FiEdit2 aria-hidden="true" /> Edit profile
        </Link>
      </div>

      {/* Details */}
      <Panel title="Profile details">
        <div className="grid gap-3 sm:grid-cols-2">
          <Info icon={FiMail} label="Email">{user?.email}</Info>
          <Info icon={FiPhone} label="Phone">{user?.phone}</Info>
          <Info icon={FiMapPin} label="City">{wp.city}</Info>
          <Info icon={FiMapPin} label="Address">{wp.address}</Info>
          <Info icon={FiAward} label="Experience">{wp.experience != null ? `${wp.experience} years` : ""}</Info>
          <Info icon={FiShield} label="Verified on">{wp.verifiedAt ? fmtDate(wp.verifiedAt) : ""}</Info>
          <Info icon={FiTool} label="Service categories"><Chips items={wp.categories} /></Info>
          <Info icon={FiTool} label="Skills"><Chips items={wp.skills} /></Info>
          <div className="sm:col-span-2">
            <Info icon={FiUser} label="About me">{wp.bio}</Info>
          </div>
          {wp.rejectionReason && (
            <div className="sm:col-span-2">
              <Info icon={FiAlertCircle} label="Admin note">{wp.rejectionReason}</Info>
            </div>
          )}
        </div>
      </Panel>

      {/* Records */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <RecordTile icon={FiBriefcase} label={`Jobs · ${completed} done`} value={jobs.length} tone="bg-blue-50 text-blue-600" active={tab === "jobs"} onClick={() => setTab("jobs")} />
        <RecordTile icon={FiStar} label="Reviews" value={wp.reviewCount ?? 0} tone="bg-amber-50 text-amber-600" active={tab === "reviews"} onClick={() => setTab("reviews")} />
        <RecordTile icon={FiAlertCircle} label="Complaints" value={complaints ?? 0} tone="bg-rose-50 text-rose-600" active={tab === "complaints"} onClick={() => setTab("complaints")} />
        <RecordTile icon={FiDollarSign} label={`Payments · ${formatMoney(earn?.totalEarnings || 0)}`} value={earn?.paidJobs ?? 0} tone="bg-emerald-50 text-emerald-600" onClick={() => navigate({ hash: "#earnings" })} />
        <RecordTile icon={FiSend} label="Payouts" value={payouts ?? 0} tone="bg-violet-50 text-violet-600" onClick={() => navigate({ hash: "#earnings" })} />
      </div>

      <Panel>
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {tab === "jobs" && <JobHistory jobs={jobs} />}
        {tab === "reviews" && (user?._id ? <ReviewList workerId={user._id} pageSize={5} /> : null)}
        {tab === "complaints" && (
          <div>
            <MyComplaintsPanel />
            <Link to="/complaints" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 hover:underline">
              <FiCalendar aria-hidden="true" /> Raise a new complaint
            </Link>
          </div>
        )}
      </Panel>
    </div>
  );
}

export default WorkerProfileHub;
