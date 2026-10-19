import { motion } from "framer-motion";
import { FiSearch, FiMapPin, FiArrowRight, FiUserPlus, FiLock, FiClock } from "react-icons/fi";
import { FaGooglePlay, FaApple } from "react-icons/fa";
import { MdVerified, MdCurrencyRupee } from "react-icons/md";
import { HiShieldCheck } from "react-icons/hi2";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import Container from "../components/common/Container";
import { useShowWorkerPromos } from "../hooks/useShowWorkerPromos";
import { useAuth, ROLE_DASHBOARD_PATH } from "../context/AuthContext";
import { fadeUp } from "../animations/variants";

// Drop your own worker photo at /public/hero-worker.png (transparent PNG looks best).
const HERO_IMG = "/hero-worker.png";
// Full-width blurred living-room backdrop behind the whole hero (from the design mockup).
const HERO_BG = "/hero-bg.jpg";
const HERO_FALLBACK =
  "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=900&auto=format&fit=crop";

const TRUST = [
  { icon: MdVerified, label: "Verified Professionals" },
  { icon: MdCurrencyRupee, label: "Transparent Pricing" },
  { icon: FiLock, label: "Safe Payments" },
  { icon: FiClock, label: "On-time Service" },
];

const STEPS = [
  { t: "Choose a Service", d: "Select the type of work you need", c: "bg-navy-800" },
  { t: "Pick a Professional", d: "Choose from verified experts near you", c: "bg-orange-500" },
  { t: "Book & Relax", d: "They come, do the work, you relax!", c: "bg-emerald-500" },
];

function SearchBand() {
  const { register, handleSubmit } = useForm();
  const navigate = useNavigate();

  const onSubmit = (data) => {
    const params = new URLSearchParams();
    const q = (data.query || "").trim();
    const city = (data.location || "").trim();
    if (q) params.set("q", q);
    if (city) params.set("city", city);
    const qs = params.toString();
    navigate(qs ? `/workers/search?${qs}` : "/workers/search");
  };

  return (
    <Container className="relative z-10 -mt-6 sm:-mt-10">
      <form
        onSubmit={handleSubmit(onSubmit)}
        role="search"
        aria-label="Search for a worker"
        className="flex flex-col items-stretch gap-3 rounded-2xl bg-navy-800 p-4 shadow-card lg:flex-row lg:items-center lg:gap-6 lg:px-10 lg:py-5"
      >
        <h2 className="font-display text-xl font-semibold text-white lg:whitespace-nowrap lg:text-2xl !text-white">
          What are you looking for?
        </h2>

        <div className="flex flex-1 flex-col overflow-hidden rounded-xl bg-white sm:flex-row">
          <label className="flex flex-1 items-center gap-3 px-4 py-3">
            <FiSearch className="shrink-0 text-lg text-navy-400" aria-hidden="true" />
            <span className="sr-only">Service</span>
            <input
              type="text"
              placeholder="Search for Electrician, Plumber, Carpenter..."
              className="w-full min-w-0 bg-transparent text-sm text-navy-800 placeholder:text-navy-400 focus:outline-none"
              {...register("query")}
            />
          </label>
          <label className="flex flex-1 items-center gap-3 border-t border-navy-100 px-4 py-3 sm:border-l sm:border-t-0">
            <FiMapPin className="shrink-0 text-lg text-orange-500" aria-hidden="true" />
            <span className="sr-only">Location</span>
            <input
              type="text"
              placeholder="Enter your location"
              className="w-full min-w-0 bg-transparent text-sm text-navy-800 placeholder:text-navy-400 focus:outline-none"
              {...register("location")}
            />
          </label>
        </div>

        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-8 py-3 font-display font-semibold text-white transition-colors hover:bg-orange-600 lg:py-3.5"
        >
          <FiSearch aria-hidden="true" /> Search
        </button>
      </form>
    </Container>
  );
}

function Hero() {
  const showWorkerPromos = useShowWorkerPromos();
  const { user } = useAuth();
  return (
    <>
      <section
        id="top"
        className="relative overflow-hidden bg-white bg-cover bg-center bg-no-repeat pb-16 pt-8 sm:pb-20 sm:pt-12 lg:pb-0 lg:pt-14"
        style={{ backgroundImage: `url(${HERO_BG})` }}
      >
        {/* soft white fade on the left so the headline stays crisp over the photo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/80 via-white/30 to-transparent"
        />
        <Container className="relative grid items-center gap-8 lg:grid-cols-[1.05fr_0.8fr_0.75fr] lg:gap-4">
          {/* Copy */}
          <div className="order-1 lg:pb-16">
            <motion.span
              initial="hidden"
              animate="visible"
              variants={fadeUp}
              className="inline-flex items-center gap-2 rounded-full bg-navy-50 px-3 py-1.5 text-xs font-medium text-navy-700 sm:text-sm"
            >
              <HiShieldCheck className="text-base text-navy-500" aria-hidden="true" />
              Admin-approved professionals for home services
            </motion.span>

            <motion.h1
              initial="hidden"
              animate="visible"
              custom={1}
              variants={fadeUp}
              className="mt-4 text-[2.25rem] font-extrabold leading-[1.1] tracking-tight text-navy-800 sm:text-5xl xl:text-[3.5rem]"
            >
              Find Trusted Workers
              <span className="block text-orange-500">For Every Work</span>
            </motion.h1>

            <motion.p
              initial="hidden"
              animate="visible"
              custom={2}
              variants={fadeUp}
              className="mt-4 max-w-md text-base text-navy-600 sm:text-lg"
            >
              Connect with verified and experienced professionals near you. Quick booking, safe
              payments and quality work – all in one platform.
            </motion.p>

            <motion.div
              initial="hidden"
              animate="visible"
              custom={3}
              variants={fadeUp}
              className="mt-6 flex flex-col gap-3 sm:flex-row"
            >
              <Link
                to="/workers/search"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-6 py-3 text-sm font-semibold text-white shadow-glow transition-colors hover:bg-orange-600"
              >
                Book a Worker <FiArrowRight aria-hidden="true" />
              </Link>
              {showWorkerPromos ? (
                <Link
                  to="/register-worker"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-navy-800 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-navy-700"
              >
                Join as a Worker <FiUserPlus aria-hidden="true" />
              </Link>
              ) : (
                <Link
                  to={user?.role === "user" ? "/user/dashboard#bookings" : ROLE_DASHBOARD_PATH[user?.role] || "/"}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-navy-800 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-navy-700"
                >
                  {user?.role === "user" ? "My Bookings" : "My Dashboard"} <FiArrowRight aria-hidden="true" />
                </Link>
              )}
            </motion.div>

            <motion.ul
              initial="hidden"
              animate="visible"
              custom={4}
              variants={fadeUp}
              className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:max-w-xl"
            >
              {TRUST.map(({ icon: Icon, label }) => (
                <li
                  key={label}
                  className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 shadow-soft"
                >
                  <Icon className="shrink-0 text-2xl text-orange-500" aria-hidden="true" />
                  <span className="text-xs font-medium leading-tight text-navy-700">{label}</span>
                </li>
              ))}
            </motion.ul>
          </div>

          {/* Worker photo */}
          <div className="order-3 flex items-end justify-center self-end lg:order-2">
            <img
              src={HERO_IMG}
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = HERO_FALLBACK;
                e.currentTarget.className =
                  "h-72 w-full max-w-sm rounded-[2rem] object-cover object-top shadow-card sm:h-96 lg:h-[26rem]";
              }}
              alt="Smiling KaamSetu professional wearing a safety helmet"
              className="h-auto max-h-[22rem] w-auto max-w-full object-contain object-bottom sm:max-h-[26rem] lg:max-h-[30rem]"
              width={330}
              height={442}
              loading="eager"
            />
          </div>

          {/* Side cards */}
          <div className="order-2 flex flex-col gap-4 lg:order-3 lg:pb-16">
            <div className="rounded-2xl bg-white/95 p-5 shadow-card backdrop-blur-sm">
              <h2 className="font-display text-base font-semibold text-navy-800">
                Book in 3 Simple Steps
              </h2>
              <ol className="mt-4 space-y-4">
                {STEPS.map((s, i) => (
                  <li key={s.t} className="flex items-start gap-3">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${s.c}`}
                    >
                      {i + 1}
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-navy-800">{s.t}</span>
                      <span className="block text-xs text-navy-500">{s.d}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-2xl bg-white/95 p-5 shadow-card backdrop-blur-sm">
              <h2 className="font-display text-base font-semibold text-navy-800">
                Download Our App
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href="#"
                  className="flex items-center gap-2 rounded-lg bg-black px-3 py-2 text-white"
                >
                  <FaGooglePlay aria-hidden="true" />
                  <span className="text-[10px] leading-tight">
                    GET IT ON
                    <span className="block text-sm font-semibold">Google Play</span>
                  </span>
                </a>
                <a
                  href="#"
                  className="flex items-center gap-2 rounded-lg bg-black px-3 py-2 text-white"
                >
                  <FaApple className="text-lg" aria-hidden="true" />
                  <span className="text-[10px] leading-tight">
                    Download on the
                    <span className="block text-sm font-semibold">App Store</span>
                  </span>
                </a>
              </div>
            </div>
          </div>
        </Container>
      </section>

      <SearchBand />
    </>
  );
}

export default Hero;
