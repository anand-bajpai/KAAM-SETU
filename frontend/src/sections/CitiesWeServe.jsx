import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { FiMapPin } from "react-icons/fi";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { CITIES_WE_SERVE } from "../constants";
import { fadeUp } from "../animations/variants";

function CitiesWeServe() {
  return (
    <section id="cities" className="section-y bg-navy-50/50">
      <Container>
        <SectionHeading
          eyebrow="Cities We Serve"
          title="Live in 120+ cities across India"
          subtitle="From metros to growing towns — verified workers, wherever you are."
        />

        <div className="mt-8 sm:mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          {CITIES_WE_SERVE.map(({ id, name, workers }, index) => (
            <motion.div
              key={id}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.4 }}
              custom={index}
              variants={fadeUp}
              whileHover={{ y: -3 }}
            >
              <Link
                to={`/workers/search?city=${encodeURIComponent(name.replace(" NCR", ""))}`}
                className="card-surface flex items-center gap-3 p-4 hover:shadow-card"
              >
                <FiMapPin className="shrink-0 text-orange-500 text-xl" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate font-display font-semibold text-navy-800">{name}</span>
                  <span className="block text-xs text-navy-400">{workers} workers</span>
                </span>
              </Link>
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default CitiesWeServe;
