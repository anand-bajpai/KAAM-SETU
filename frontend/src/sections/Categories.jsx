import { motion } from "framer-motion";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { CATEGORIES } from "../constants";
import { fadeUp } from "../animations/variants";

function Categories() {
  return (
    <section id="categories" className="py-20 sm:py-28 bg-navy-50/50">
      <Container>
        <SectionHeading
          eyebrow="Popular Categories"
          title="Every trade, one platform"
          subtitle="Browse verified professionals across 20+ skilled service categories."
        />

        <div className="mt-14 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
          {CATEGORIES.map(({ id, name, icon: Icon, count }, index) => (
            <motion.a
              key={id}
              href={`#${id}`}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.4 }}
              custom={index}
              variants={fadeUp}
              whileHover={{ y: -6 }}
              className="card-surface group flex flex-col items-center gap-3 p-6 text-center hover:shadow-glow hover:border-orange-200"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-50 text-navy-700 text-2xl transition-colors duration-300 group-hover:bg-orange-500 group-hover:text-white">
                <Icon aria-hidden="true" />
              </span>
              <span className="font-display font-semibold text-navy-800 text-sm">{name}</span>
              <span className="text-xs text-navy-400">{count}</span>
            </motion.a>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default Categories;
