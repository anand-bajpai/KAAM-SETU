import { Fragment } from "react";
import { motion } from "framer-motion";
import { FiSearch, FiCalendar, FiUserCheck, FiArrowRight } from "react-icons/fi";
import { HiShieldCheck } from "react-icons/hi2";
import Container from "../components/common/Container";
import { fadeUp } from "../animations/variants";

const STEPS = [
  { title: "Search", desc: "Search for the service you need and choose the best professional.", icon: FiSearch, card: "bg-blue-50", badge: "bg-blue-600", ic: "text-blue-600" },
  { title: "Book", desc: "Pick a date & time that suits you and confirm your booking.", icon: FiCalendar, card: "bg-orange-50", badge: "bg-orange-500", ic: "text-orange-500" },
  { title: "Work in Progress", desc: "Our professional will arrive on time and get the job done.", icon: FiUserCheck, card: "bg-emerald-50", badge: "bg-emerald-500", ic: "text-emerald-600" },
  { title: "Pay & Review", desc: "Make safe payment and leave your valuable review.", icon: HiShieldCheck, card: "bg-violet-50", badge: "bg-violet-700", ic: "text-violet-700" },
];

function HowItWorks() {
  return (
    <section id="how-it-works" className="py-10 sm:py-12">
      <Container>
        <h2 className="text-center font-display text-2xl font-bold text-navy-800 sm:text-3xl">
          How KaamSetu Works?
        </h2>

        <ol className="mt-8 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:flex lg:gap-3">
          {STEPS.map((s, i) => (
            <Fragment key={s.title}>
              <motion.li
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.3 }}
                custom={i}
                variants={fadeUp}
                className={`relative flex flex-1 flex-col items-center rounded-2xl px-5 pb-6 pt-7 text-center ${s.card}`}
              >
                <span className={`absolute left-4 top-4 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ${s.badge}`}>
                  {i + 1}
                </span>
                <s.icon className={`text-5xl ${s.ic}`} aria-hidden="true" />
                <h3 className="mt-3 font-display text-lg font-semibold text-navy-800">{s.title}</h3>
                <p className="mt-1 max-w-[16rem] text-sm text-navy-600">{s.desc}</p>
              </motion.li>
              {i < STEPS.length - 1 && (
                <li aria-hidden="true" className="hidden items-center text-navy-300 lg:flex">
                  <FiArrowRight className="text-xl" />
                </li>
              )}
            </Fragment>
          ))}
        </ol>
      </Container>
    </section>
  );
}

export default HowItWorks;
