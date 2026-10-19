import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiUser, FiMapPin, FiChevronDown, FiSearch, FiTool, FiShield, FiClock, FiMessageCircle, FiChevronRight } from "react-icons/fi";
import MobileShell from "./MobileShell";
import LocationSheet from "./LocationSheet";
import { useAuth } from "../context/AuthContext";
import { useUserLocation } from "../context/LocationContext";
import { useBookableCategories } from "../hooks/useBookableCategories";
import { CATEGORIES } from "../constants";

const ICON_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.icon]));
const QUICK_CHIPS = ["AC Repair", "Cleaning", "Electrician", "Plumber"];

const TRUST = [
  { icon: FiShield, text: "Admin-reviewed professionals" },
  { icon: FiClock, text: "Kaam poora hone ke baad hi payment" },
  { icon: FiMessageCircle, text: "Complaint ho to team review karti hai" },
];

function MobileHome() {
  const { user } = useAuth();
  const { location, status, detect } = useUserLocation();
  const navigate = useNavigate();
  const categories = useBookableCategories();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Auto-select the user's location on first visit (browser permission prompt appears).
  useEffect(() => {
    if (!location) detect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = useMemo(
    () => categories.map((c) => ({ ...c, Icon: ICON_BY_ID[c.id] || FiTool })),
    [categories]
  );

  const q = query.trim().toLowerCase();
  const matches = q ? items.filter((c) => c.name.toLowerCase().includes(q)) : null;

  const bookCategory = (categoryId) =>
    navigate("/app/book", { state: { presetCategory: categoryId, presetCity: location?.city || "" } });

  const locationLabel = location
    ? [location.area, location.city && location.city !== location.area ? location.city : ""].filter(Boolean).join(", ")
    : status === "detecting"
      ? "Location dhoondh rahe hain…"
      : "Location chunein";

  const initial = user?.name?.trim()?.[0]?.toUpperCase();
  const firstName = user?.name?.split(" ")[0];

  return (
    <MobileShell nav>
      {/* Top: location (left) + profile (right) */}
      <header className="sticky top-0 z-30 bg-navy-800 px-4 pb-4 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            aria-label="Change service location"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
              <FiMapPin className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] uppercase tracking-wide text-navy-200">Service location</span>
              <span className="flex items-center gap-1 truncate font-display text-sm font-semibold">
                <span className="truncate">{locationLabel}</span>
                <FiChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate("/app/profile")}
            aria-label="Profile"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white font-display font-bold text-navy-800"
          >
            {initial || <FiUser className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>

        {/* Search */}
        <label className="mt-4 flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-slate-500 shadow-soft focus-within:ring-2 focus-within:ring-orange-500">
          <FiSearch className="h-5 w-5 shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for 'AC service'"
            className="w-full bg-transparent text-sm text-navy-800 outline-none placeholder:text-slate-400"
            aria-label="Search services"
          />
        </label>
      </header>

      <div className="flex-1 space-y-6 px-4 pb-6 pt-5">
        {!query && (
          <div>
            <p className="font-display text-lg font-bold text-navy-800">
              {firstName ? `Namaste, ${firstName}` : "Namaste!"}
            </p>
            <p className="text-sm text-slate-500">Aaj ghar ka kaun sa kaam karwana hai?</p>
          </div>
        )}

        {/* Search results */}
        {matches && (
          <section>
            {matches.length > 0 ? (
              <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white">
                {matches.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => bookCategory(c.id)}
                      className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50"
                    >
                      <c.Icon className="h-5 w-5 text-navy-800" aria-hidden="true" />
                      <span className="flex-1 font-medium text-navy-800">{c.name}</span>
                      <FiChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-2xl bg-white p-5 text-center">
                <p className="text-sm text-slate-600">"{query}" ke liye koi service nahi mili.</p>
                <button
                  type="button"
                  onClick={() => navigate("/app/book", { state: { presetCity: location?.city || "" } })}
                  className="mt-3 rounded-full bg-orange-500 px-5 py-2 text-sm font-semibold text-white"
                >
                  Seedha booking karein
                </button>
              </div>
            )}
          </section>
        )}

        {!query && (
          <>
            {/* Hero offer */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-700 to-navy-900 p-5 text-white">
              <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-orange-500/30 blur-xl" aria-hidden="true" />
              <div className="absolute -bottom-10 right-10 h-24 w-24 rounded-full bg-orange-400/20 blur-lg" aria-hidden="true" />
              <p className="relative text-[11px] font-semibold uppercase tracking-wider text-orange-300">Tyohar ki taiyari</p>
              <h2 className="relative mt-1 font-display text-2xl font-extrabold leading-tight text-white">
                Diwali se pehle<br />ghar ki safai
              </h2>
              <p className="relative mt-2 max-w-[16rem] text-sm text-navy-100">
                Verified professionals, kaam poora hone ke baad payment.
              </p>
              <button
                type="button"
                onClick={() => navigate("/app/book", { state: { presetCity: location?.city || "" } })}
                className="relative mt-4 inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white shadow-glow"
              >
                Abhi book karein <FiChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </section>

            {/* Quick chips */}
            <section className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {QUICK_CHIPS.map((name) => {
                const match = items.find((c) => c.name.toLowerCase() === name.toLowerCase());
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => match && bookCategory(match.id)}
                    className="shrink-0 snap-start rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-navy-800 shadow-soft transition hover:border-orange-300"
                  >
                    {name}
                  </button>
                );
              })}
            </section>

            {/* Categories grid */}
            <section>
              <div className="mb-3 flex items-end justify-between">
                <h2 className="font-display text-base font-bold text-navy-800">Services</h2>
                <button type="button" onClick={() => navigate("/services")} className="text-xs font-semibold text-orange-600">
                  Sab dekhein
                </button>
              </div>
              <div className="grid grid-cols-4 gap-x-2 gap-y-4">
                {items.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => bookCategory(c.id)}
                    className="flex flex-col items-center gap-2 text-center"
                  >
                    <span className="flex h-16 w-full items-center justify-center rounded-2xl border border-navy-100 bg-white shadow-soft transition active:scale-95">
                      <c.Icon className="h-6 w-6 text-navy-800" aria-hidden="true" />
                    </span>
                    <span className="text-[11px] font-medium leading-tight text-slate-700">{c.name}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Trust */}
            <section className="rounded-3xl bg-white p-5 shadow-soft">
              <h2 className="mb-3 font-display text-base font-bold text-navy-800">KaamSetu par bharosa kyun</h2>
              <ul className="space-y-3">
                {TRUST.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-center gap-3 text-sm text-slate-700">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-600">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>

      <LocationSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </MobileShell>
  );
}

export default MobileHome;
