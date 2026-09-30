import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { CATEGORIES } from "../constants";
import { fadeUp } from "../animations/variants";

function Categories() {
  return (
    <section id="categories" className="section-y bg-navy-50/50">
      <Container>
        <SectionHeading
          eyebrow="Popular Categories"
          title="Every trade, one platform"
          subtitle="Browse verified professionals across 20+ skilled service categories."
        />

        <div className="mt-8 sm:mt-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {CATEGORIES.map(({ id, name, icon: Icon, count }, index) => (
            <motion.div
              key={id}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              custom={index}
              variants={fadeUp}
              whileHover={{ y: -4 }}
            >
              <Link
                to={id === "more" ? "/services" : `/workers/search?q=${encodeURIComponent(name)}`}
                className="card-surface group flex h-full flex-row items-center gap-3 p-3 text-left hover:shadow-glow hover:border-orange-200 sm:flex-col sm:gap-2 sm:p-5 sm:text-center"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:h-12 sm:w-12 bg-navy-50 text-navy-700 text-xl transition-colors duration-300 group-hover:bg-orange-500 group-hover:text-white">
                  <Icon aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-display font-semibold text-navy-800 text-sm">{name}</span>
                  <span className="block text-xs text-navy-400">{count}</span>
                </span>
              </Link>
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default Categories;
