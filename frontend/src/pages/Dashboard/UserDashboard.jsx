import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import DashboardShell from "./DashboardShell";
import BookingCreateForm from "../../components/dashboard/BookingCreateForm";
import MyBookingsPanel from "../../components/dashboard/MyBookingsPanel";
import RecentBookingCard from "../../components/dashboard/RecentBookingCard";

function UserDashboard() {
  const { user } = useAuth();
  // Bumping this forces MyBookingsPanel to reload right after a new
  // booking is created, without lifting the whole booking list up here.
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <DashboardShell title="Your dashboard">
      <p className="mb-8 text-slate-600">Welcome back, {user?.name}.</p>

      <h2 className="mb-3 text-lg font-semibold text-slate-900">Recent booking</h2>
      <RecentBookingCard key={refreshKey} />

      <div className="mb-4 mt-12 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Book a service</h2>
          <p className="text-sm text-slate-500">
            Tell us what you need — we'll match you with an approved worker in your city, or you can
            pick one yourself.
          </p>
        </div>
        <Link
          to="/workers/search"
          className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
        >
          Browse &amp; search workers
        </Link>
      </div>
      <BookingCreateForm onCreated={() => setRefreshKey((k) => k + 1)} />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="bookings">
        Your bookings
      </h2>
      <MyBookingsPanel refreshKey={refreshKey} />

      {/* PHASE 9C — complaint + dispute management */}
      <div className="mb-4 mt-12">
        <Link
          to="/complaints"
          className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          My complaints →
        </Link>
        <p className="mt-2 text-xs text-slate-500">Raise a complaint about a booking, or check on one you've filed.</p>
      </div>
    </DashboardShell>
  );
}

export default UserDashboard;
