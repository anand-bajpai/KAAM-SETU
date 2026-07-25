import { motion } from "framer-motion";
import { FiMapPin } from "react-icons/fi";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { CITIES_WE_SERVE } from "../constants";
import { fadeUp } from "../animations/variants";

function CitiesWeServe() {
  return (
    <section id="cities" className="py-20 sm:py-28 bg-navy-50/50">
      <Container>
        <SectionHeading
          eyebrow="Cities We Serve"
          title="Live in 120+ cities across India"
          subtitle="From metros to growing towns — verified workers, wherever you are."
        />

        <div className="mt-14 grid grid-cols-2 sm:grid-cols-4 gap-5">
          {CITIES_WE_SERVE.map(({ id, name, workers }, index) => (
            <motion.div
              key={id}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.4 }}
              custom={index}
              variants={fadeUp}
              whileHover={{ y: -4 }}
              className="card-surface p-6 flex flex-col gap-2 hover:shadow-card"
            >
              <FiMapPin className="text-orange-500 text-xl" aria-hidden="true" />
              <p className="font-display font-semibold text-navy-800">{name}</p>
              <p className="text-xs text-navy-400">{workers} workers</p>
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default CitiesWeServe;
