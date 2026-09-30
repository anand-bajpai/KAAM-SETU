import { motion } from "framer-motion";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { WHY_CHOOSE_US } from "../constants";
import { fadeUp } from "../animations/variants";

function WhyChooseUs() {
  return (
    <section className="section-y">
      <Container>
        <SectionHeading
          eyebrow="Why KaamSetu"
          title="Built on trust, backed by verification"
          subtitle="We built the safeguards you'd want before letting someone into your home."
        />

        <div className="mt-8 sm:mt-10 grid sm:grid-cols-3 gap-4 sm:gap-6">
          {WHY_CHOOSE_US.map(({ id, icon: Icon, title, description }, index) => (
            <motion.div
              key={id}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.3 }}
              custom={index}
              variants={fadeUp}
              className="card-surface p-5 sm:p-7 hover:shadow-card hover:-translate-y-1"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-50 text-orange-500 text-xl">
                <Icon aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display font-semibold text-lg text-navy-800">{title}</h3>
              <p className="mt-2 text-sm text-navy-500 leading-relaxed">{description}</p>
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default WhyChooseUs;
