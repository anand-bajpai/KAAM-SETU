import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FiCheck, FiX, FiZap, FiClock } from "react-icons/fi";
import { formatScheduledFor } from "../bookingStatus";
import { categoryLabel, formatCountdown, isOfferOpen } from "./quickJob";

const ACCEPTED = new Set(["accepted", "in_progress"]);

/**
 * The Quick jobs section. Requests waiting for an answer come first, with
 * Accept and Decline. Accepted jobs show the customer's contact and full
 * address, which the server only reveals after acceptance. Finished requests
 * are listed last.
 */
function WorkerQuickJobs({ bookings, loading, error, onAccept, onDecline }) {
  const [now, setNow] = useState(() => Date.now());
  const [actionError, setActionError] = useState("");

  // Accept/decline can fail (for example, the offer just expired). Show why instead of an unhandled error.
  const run = (action) => {
    setActionError("");
    action().catch((err) => setActionError(err?.response?.data?.message || "That did not work. Please try again."));
  };

  // Keep the "Respond within" countdowns current while the section is open.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  if (loading) return <p className="py-8 text-center text-sm text-slate-500">Loading quick jobs…</p>;
  if (error) return <p role="alert" className="py-8 text-center text-sm text-red-600">{error}</p>;

  const waiting = bookings.filter((b) => isOfferOpen(b, now));
  const accepted = bookings.filter((b) => ACCEPTED.has(b.status));
  const ended = bookings.filter((b) => !isOfferOpen(b, now) && !ACCEPTED.has(b.status));

  if (bookings.length === 0 && !actionError) {
    return (
      <div className="flex flex-col items-center py-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-orange-50 text-orange-500">
          <FiZap aria-hidden="true" />
        </span>
        <p className="mt-3 font-display font-semibold text-navy-800">No quick jobs right now</p>
        <p className="mt-1 max-w-xs text-sm text-slate-500">
          When a customer asks for instant service, it shows here and rings your phone.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {actionError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {actionError}
        </p>
      )}
      <Group title="Waiting for your answer" empty="Nothing waiting.">
        {waiting.map((b) => (
          <Card key={b._id}>
            <Header booking={b} />
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-orange-700">
              <FiClock aria-hidden="true" /> Respond within {formatCountdown(new Date(b.quickJobExpiresAt).getTime() - now)}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => run(() => onDecline(b._id))}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-red-200 py-2.5 text-sm font-semibold text-red-700"
              >
                <FiX aria-hidden="true" /> Decline
              </button>
              <button
                type="button"
                onClick={() => run(() => onAccept(b._id))}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-white"
              >
                <FiCheck aria-hidden="true" /> Accept
              </button>
            </div>
          </Card>
        ))}
      </Group>

      <Group title="Accepted" empty="No accepted quick jobs.">
        {accepted.map((b) => (
          <Card key={b._id}>
            <Header booking={b} />
            <dl className="mt-3 grid grid-cols-1 gap-1 text-sm text-slate-700">
              <div>
                <dt className="sr-only">Customer</dt>
                <dd>
                  {b.user?.name || "Customer"}
                  {b.user?.phone ? ` · ${b.user.phone}` : ""}
                </dd>
              </div>
              <div>
                <dt className="sr-only">Address</dt>
                <dd>{b.address}, {b.city}</dd>
              </div>
            </dl>
            <Link to="/worker/dashboard#jobs" className="mt-3 inline-block text-sm font-semibold text-navy-800 underline">
              Start or complete in Jobs
            </Link>
          </Card>
        ))}
      </Group>

      {ended.length > 0 && (
        <Group title="Ended">
          {ended.slice(0, 5).map((b) => (
            <Card key={b._id} muted>
              <Header booking={b} />
              <p className="mt-1 text-xs text-slate-500">{endedLabel(b)}</p>
            </Card>
          ))}
        </Group>
      )}
    </div>
  );
}

function endedLabel(b) {
  if (b.status === "pending") return "Offer expired";
  if (b.status === "rejected") return "You declined";
  if (b.status === "completed") return "Completed";
  if (b.status === "cancelled") return "Cancelled by customer";
  return b.status.replace("_", " ");
}

function Group({ title, empty, children }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : [children].filter(Boolean);
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {items.length > 0 ? <div className="space-y-3">{items}</div> : empty && <p className="text-sm text-slate-400">{empty}</p>}
    </section>
  );
}

function Card({ children, muted = false }) {
  return (
    <article className={`rounded-2xl border p-4 shadow-sm ${muted ? "border-slate-200 bg-slate-50" : "border-orange-100 bg-white"}`}>
      {children}
    </article>
  );
}

function Header({ booking }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-display font-semibold text-navy-800">{categoryLabel(booking.category)}</p>
        <p className="text-xs text-slate-500">
          {booking.city} · {formatScheduledFor(booking.scheduledFor)}
        </p>
        {booking.description && <p className="mt-1 text-sm text-slate-600">{booking.description}</p>}
      </div>
    </div>
  );
}

export default WorkerQuickJobs;
