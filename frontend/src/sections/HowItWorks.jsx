import { motion } from "framer-motion";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { HOW_IT_WORKS } from "../constants";
import { fadeUp } from "../animations/variants";

function HowItWorks() {
  return (
    <section id="how-it-works" className="section-y bg-navy-50/50">
      <Container>
        <SectionHeading
          eyebrow="How It Works"
          title="Six steps to a job well done"
          subtitle="From search to review — a simple, trackable journey every time."
        />

        <div className="mt-8 sm:mt-10 relative">
          {/* Connecting line */}
          <div className="hidden lg:block absolute top-[22px] left-0 right-0 h-0.5 bg-navy-100" aria-hidden="true" />

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-8 lg:gap-6">
            {HOW_IT_WORKS.map((step, index) => (
              <motion.div
                key={step.id}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.4 }}
                custom={index}
                variants={fadeUp}
                className="relative flex flex-col items-center text-center"
              >
                <span className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full bg-navy-800 font-display font-bold text-white shadow-soft">
                  {index + 1}
                </span>
                <h3 className="mt-4 font-display font-semibold text-navy-800">{step.title}</h3>
                <p className="mt-1 text-xs sm:text-sm text-navy-500">{step.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

export default HowItWorks;
