import { motion } from "framer-motion";
import { FiCpu, FiTrendingUp, FiMic } from "react-icons/fi";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { fadeUp } from "../animations/variants";

const AI_FEATURES = [
  {
    id: "recommendation",
    icon: FiCpu,
    title: "AI Worker Recommendation",
    description: "Our engine matches you with the best-fit professional based on job type, urgency and reviews.",
  },
  {
    id: "estimation",
    icon: FiTrendingUp,
    title: "AI Cost Estimation",
    description: "Get an instant, data-backed price estimate before you even book — no guesswork.",
  },
  {
    id: "voice",
    icon: FiMic,
    title: "Voice Search",
    description: "Just speak your problem in Hindi or English and let KaamSetu find the right expert.",
  },
];

function AIFeatures() {
  return (
    <section className="section-y bg-navy-800 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid-pattern bg-[size:40px_40px] opacity-[0.04]" aria-hidden="true" />
      <Container className="relative">
        <SectionHeading
          eyebrow="Coming Soon"
          title="Smarter booking, powered by AI"
          subtitle="We're building intelligent tools to make finding the right worker effortless."
          className="[&_h2]:text-white [&_p]:text-navy-300"
        />

        <div className="mt-8 sm:mt-10 grid sm:grid-cols-3 gap-6">
          {AI_FEATURES.map(({ id, icon: Icon, title, description }, index) => (
            <motion.div
              key={id}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.4 }}
              custom={index}
              variants={fadeUp}
              className="rounded-2xl border border-white/10 bg-white/5 p-7 backdrop-blur-sm hover:bg-white/10 transition-colors"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 text-xl">
                <Icon aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm text-navy-300 leading-relaxed">{description}</p>
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default AIFeatures;
