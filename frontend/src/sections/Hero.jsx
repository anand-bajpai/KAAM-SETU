import { motion } from "framer-motion";
import { FiSearch, FiMapPin, FiShield, FiStar, FiClock } from "react-icons/fi";
import { useForm } from "react-hook-form";
import Container from "../components/common/Container";
import Button from "../components/common/Button";
import { fadeUp, slideInRight } from "../animations/variants";

function HeroSearchBar() {
  const { register, handleSubmit } = useForm();

  const onSubmit = (data) => {
    // Wire to booking/search flow once backend APIs are live
    // eslint-disable-next-line no-console
    console.log("Search submitted:", data);
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="glass-card flex flex-col sm:flex-row gap-3 rounded-2xl p-3 sm:p-2"
      role="search"
      aria-label="Search for a worker"
    >
      <div className="flex flex-1 items-center gap-3 rounded-xl bg-white px-4 py-3">
        <FiSearch className="text-navy-400 text-lg shrink-0" aria-hidden="true" />
        <label htmlFor="service-search" className="sr-only">
          What service do you need?
        </label>
        <input
          id="service-search"
          type="text"
          placeholder="What do you need? e.g. Electrician"
          className="w-full bg-transparent text-sm text-navy-800 placeholder:text-navy-400 focus:outline-none"
          {...register("query")}
        />
      </div>

      <div className="flex flex-1 items-center gap-3 rounded-xl bg-white px-4 py-3 sm:max-w-[220px]">
        <FiMapPin className="text-navy-400 text-lg shrink-0" aria-hidden="true" />
        <label htmlFor="location-search" className="sr-only">
          Your location
        </label>
        <input
          id="location-search"
          type="text"
          placeholder="Your location"
          className="w-full bg-transparent text-sm text-navy-800 placeholder:text-navy-400 focus:outline-none"
          {...register("location")}
        />
      </div>

      <Button type="submit" variant="primary" className="!rounded-xl shrink-0">
        Find Workers
      </Button>
    </form>
  );
}

function FloatingCard({ icon: Icon, title, subtitle, className, delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay }}
      className={`absolute glass-card rounded-2xl px-4 py-3 flex items-center gap-3 animate-float ${className}`}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-50 text-orange-500">
        <Icon />
      </span>
      <div>
        <p className="text-sm font-semibold text-navy-800 leading-tight">{title}</p>
        <p className="text-xs text-navy-500 leading-tight">{subtitle}</p>
      </div>
    </motion.div>
  );
}

function Hero() {
  return (
    <section id="top" className="relative overflow-hidden bg-white pt-32 pb-20 sm:pt-40 sm:pb-28">
      {/* Background grid + glow */}
      <div className="absolute inset-0 bg-grid-pattern bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_60%_60%_at_50%_0%,black,transparent)]" />
      <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-orange-200/40 blur-3xl" />
      <div className="absolute -bottom-40 -left-40 h-96 w-96 rounded-full bg-navy-200/30 blur-3xl" />

      <Container className="relative grid lg:grid-cols-2 gap-14 items-center">
        {/* Left: Copy + Search */}
        <div>
          <motion.span initial="hidden" animate="visible" custom={0} variants={fadeUp} className="section-eyebrow">
            India's Most Trusted Workforce Platform
          </motion.span>

          <motion.h1
            initial="hidden"
            animate="visible"
            custom={1}
            variants={fadeUp}
            className="mt-5 text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight text-navy-800"
          >
            Har Kaam Ke Liye,{" "}
            <span className="relative whitespace-nowrap text-orange-500">
              Sahi Insaan
              <svg
                className="absolute -bottom-2 left-0 w-full"
                viewBox="0 0 300 12"
                fill="none"
                aria-hidden="true"
              >
                <path d="M2 9C60 2 240 2 298 9" stroke="#FF7A1A" strokeWidth="4" strokeLinecap="round" />
              </svg>
            </span>{" "}
            Se Jude.
          </motion.h1>

          <motion.p
            initial="hidden"
            animate="visible"
            custom={2}
            variants={fadeUp}
            className="mt-6 text-lg text-navy-500 max-w-xl"
          >
            Book verified electricians, plumbers, painters, carpenters and 20+ trades — background
            checked, fairly priced, and ready in as little as 30 minutes.
          </motion.p>

          <motion.div initial="hidden" animate="visible" custom={3} variants={fadeUp} className="mt-8">
            <HeroSearchBar />
          </motion.div>

          <motion.div
            initial="hidden"
            animate="visible"
            custom={4}
            variants={fadeUp}
            className="mt-8 flex flex-wrap items-center gap-6"
          >
            <div className="flex items-center gap-2 text-sm text-navy-600">
              <FiShield className="text-orange-500" />
              100% Verified Workers
            </div>
            <div className="flex items-center gap-2 text-sm text-navy-600">
              <FiStar className="text-orange-500" />
              4.8/5 Average Rating
            </div>
            <div className="flex items-center gap-2 text-sm text-navy-600">
              <FiClock className="text-orange-500" />
              30-Min Emergency Service
            </div>
          </motion.div>
        </div>

        {/* Right: Worker Image + Floating Cards */}
        <motion.div initial="hidden" animate="visible" variants={slideInRight} className="relative mx-auto max-w-md lg:max-w-none">
          <div className="relative rounded-[2.5rem] overflow-hidden shadow-card border-4 border-white">
            <img
              src="https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=800&auto=format&fit=crop"
              alt="Verified KaamSetu electrician professional at work"
              className="h-[420px] sm:h-[520px] w-full object-cover"
              loading="eager"
              width={800}
              height={520}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-navy-900/40 via-transparent to-transparent" />
          </div>

          <FloatingCard
            icon={FiShield}
            title="Verified Badge"
            subtitle="ID + Police Checked"
            className="-left-6 top-10 hidden sm:flex"
            delay={0.3}
          />
          <FloatingCard
            icon={FiStar}
            title="4.9 Rating"
            subtitle="2,300+ Reviews"
            className="-right-4 bottom-16 hidden sm:flex"
            delay={0.5}
          />
        </motion.div>
      </Container>
    </section>
  );
}

export default Hero;
