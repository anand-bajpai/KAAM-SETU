import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiCalendar, FiCheckCircle, FiClock, FiCreditCard, FiSearch, FiPlusCircle, FiAlertCircle } from "react-icons/fi";
import * as bookingService from "../../services/bookingService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import { DonutChart } from "./charts";
import { GradientStat, Panel, Skeleton, formatMoney } from "./ui";
import { BOOKING_STATUS_COLOR, BOOKING_STATUS_LABEL } from "./bookingStatus";
import RecentBookingCard from "./RecentBookingCard";

const ACTIVE = ["pending", "accepted", "in_progress"];

function ActionTile({ icon: Icon, title, text, to, tone }) {
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-card">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl ${tone}`}>
        <Icon aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-navy-800">{title}</span>
        <span className="block truncate text-xs text-slate-500">{text}</span>
      </span>
    </Link>
  );
}

function CustomerOverview({ user }) {
  const { socket } = useSocket();
  const [bookings, setBookings] = useState(null);

  const load = async () => {
    try {
      const { bookings: list } = await bookingService.listMyBookings();
      setBookings(list || []);
    } catch {
      setBookings([]);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const events = Object.values(SOCKET_EVENTS).filter((e) => /booking/i.test(e));
    events.forEach((e) => socket.on(e, load));
    return () => events.forEach((e) => socket.off(e, load));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket]);

  const stats = useMemo(() => {
    const list = bookings || [];
    const by = {};
    list.forEach((b) => { by[b.status] = (by[b.status] || 0) + 1; });
    return {
      total: list.length,
      active: list.filter((b) => ACTIVE.includes(b.status)).length,
      completed: by.completed || 0,
      spent: list.filter((b) => b.status === "completed").reduce((s, b) => s + (Number(b.price) || 0), 0),
      rows: Object.entries(by).map(([key, value]) => ({
        key, value, label: BOOKING_STATUS_LABEL[key] || key, color: BOOKING_STATUS_COLOR[key] || "#94A3B8",
      })),
    };
  }, [bookings]);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-navy-800 via-navy-700 to-navy-500 p-5 text-white shadow-card sm:p-6">
        <h2 className="font-display text-xl font-bold !text-white sm:text-2xl">Namaste, {user?.name?.split(" ")[0] || "there"} 👋</h2>
        <p className="mt-1 text-sm text-navy-100">Kaunsa kaam karwana hai aaj? Verified workers minutes me book ho jaate hain.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="#book" className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-600">
            <FiPlusCircle aria-hidden="true" /> Book a service
          </Link>
          <Link to="/workers/search" className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/25">
            <FiSearch aria-hidden="true" /> Browse workers
          </Link>
        </div>
      </div>

      {bookings === null ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <GradientStat tone="navy" icon={FiCalendar} label="Total bookings" value={stats.total} />
          <GradientStat tone="orange" icon={FiClock} label="Active now" value={stats.active} sub="Pending, accepted or in progress" />
          <GradientStat tone="green" icon={FiCheckCircle} label="Completed" value={stats.completed} />
          <GradientStat tone="purple" icon={FiCreditCard} label="Total spent" value={formatMoney(stats.spent)} sub="On completed jobs" />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title="Latest booking" subtitle="Live status — updates automatically">
            <RecentBookingCard />
          </Panel>
        </div>
        <Panel title="Your bookings by status">
          <DonutChart rows={stats.rows} centerLabel="Bookings" emptyLabel="No bookings yet" />
        </Panel>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <ActionTile to="#book" icon={FiPlusCircle} title="New booking" text="Electrician, plumber & more" tone="bg-orange-50 text-orange-600" />
        <ActionTile to="#bookings" icon={FiCalendar} title="Track bookings" text="Cancel, pay or review" tone="bg-blue-50 text-blue-600" />
        <ActionTile to="/complaints" icon={FiAlertCircle} title="Need help?" text="Raise or check a complaint" tone="bg-rose-50 text-rose-600" />
      </div>
    </div>
  );
}

export default CustomerOverview;
