import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiClipboard, FiMapPin, FiClock } from "react-icons/fi";
import MobileShell from "./MobileShell";
import { useAuth } from "../context/AuthContext";
import * as bookingService from "../services/bookingService";
import { BOOKING_STATUS_BADGE } from "../components/dashboard/bookingStatus";
import { useI18n } from "./i18n/useI18n";
import LanguageToggle from "./i18n/LanguageToggle";
import { formatBookingWhen } from "./bookingWhen";

const UPCOMING = ["pending", "accepted", "in_progress"];
const PREVIOUS = ["completed", "cancelled", "rejected"];

function MobileBookings() {
  const { isAuthenticated, loading } = useAuth();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [tab, setTab] = useState("upcoming");
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let cancelled = false;
    bookingService
      .listMyBookings()
      .then(({ bookings: list }) => {
        if (cancelled) return;
        setError("");
        setFailed(false);
        setBookings(list || []);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.response?.data?.message || "");
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, reloadKey]);

  const retry = () => {
    setError("");
    setFailed(false);
    setBookings(null);
    setReloadKey((k) => k + 1);
  };

  const visible = useMemo(() => {
    const allowed = tab === "upcoming" ? UPCOMING : PREVIOUS;
    return (bookings || []).filter((b) => allowed.includes(b.status));
  }, [bookings, tab]);

  if (loading) return null;

  if (!isAuthenticated) {
    return (
      <MobileShell nav>
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-lg font-bold text-navy-800">{t("bookings.title")}</h1>
            <LanguageToggle />
          </div>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <FiClipboard className="h-12 w-12 text-slate-300" aria-hidden="true" />
          <p className="mt-4 font-display font-semibold text-navy-800">{t("bookings.loginPrompt")}</p>
          <button
            type="button"
            onClick={() => navigate("/login", { state: { from: { pathname: "/app/bookings" } } })}
            className="mt-5 rounded-full bg-orange-500 px-6 py-2.5 text-sm font-semibold text-white"
          >
            {t("common.login")}
          </button>
        </div>
      </MobileShell>
    );
  }

  return (
    <MobileShell nav>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-lg font-bold text-navy-800">{t("bookings.title")}</h1>
          <LanguageToggle />
        </div>
        <div className="mt-3 grid grid-cols-2 rounded-full bg-slate-100 p-1">
          {[
            { id: "upcoming", label: t("bookings.upcoming") },
            { id: "previous", label: t("bookings.previous") },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setTab(option.id)}
              className={`rounded-full py-2 text-sm font-semibold transition ${
                tab === option.id ? "bg-navy-800 text-white shadow" : "text-slate-600"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 space-y-3 px-4 py-4">
        {failed && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <span>{error || t("bookings.loadFailed")}</span>
            <button type="button" onClick={retry} className="shrink-0 font-semibold underline">
              {t("common.retry")}
            </button>
          </div>
        )}
        {!failed && bookings === null && <p className="py-10 text-center text-sm text-slate-500">{t("common.loading")}</p>}

        {bookings !== null && visible.length === 0 && (
          <div className="flex flex-col items-center py-16 text-center">
            <FiClipboard className="h-12 w-12 text-slate-300" aria-hidden="true" />
            <p className="mt-4 text-sm text-slate-500">
              {t(tab === "upcoming" ? "bookings.emptyUpcoming" : "bookings.emptyPrevious")}
            </p>
            {tab === "upcoming" && (
              <button
                type="button"
                onClick={() => navigate("/app/book")}
                className="mt-5 rounded-full bg-orange-500 px-6 py-2.5 text-sm font-semibold text-white"
              >
                {t("bookings.bookService")}
              </button>
            )}
          </div>
        )}

        {visible.map((b) => (
          <article key={b._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display font-semibold capitalize text-navy-800">{b.category}</h2>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${BOOKING_STATUS_BADGE[b.status] || ""}`}>
                {t(`status.${b.status}`)}
              </span>
            </div>
            {b.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{b.description}</p>}
            <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <FiMapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {b.address}, {b.city}
              </span>
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <FiClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {formatBookingWhen(b.scheduledFor, t, locale)}
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-sm font-semibold text-navy-800">
                {b.price != null ? `₹${b.price}` : t("bookings.priceLater")}
              </span>
              <Link to={`/bookings/${b._id}`} className="text-sm font-semibold text-orange-600">
                {t("bookings.details")}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </MobileShell>
  );
}

export default MobileBookings;
