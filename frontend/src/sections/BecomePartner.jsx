import { motion } from "framer-motion";
import { FiTool, FiBriefcase, FiHome } from "react-icons/fi";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import Button from "../components/common/Button";
import { fadeUp } from "../animations/variants";

const PARTNER_TYPES = [
  {
    id: "worker",
    icon: FiTool,
    title: "Individual Worker",
    description: "Join as a skilled tradesperson and get steady bookings in your area.",
    cta: "Apply as Worker",
  },
  {
    id: "contractor",
    icon: FiBriefcase,
    title: "Contractor",
    description: "Bring your team on board and manage bookings for multiple workers.",
    cta: "Apply as Contractor",
  },
  {
    id: "business",
    icon: FiHome,
    title: "Business",
    description: "Register your service business and reach thousands of new customers.",
    cta: "Register Business",
  },
];

function BecomePartner() {
  return (
    <section id="become-partner" className="py-20 sm:py-28">
      <Container>
        <SectionHeading
          eyebrow="Become a Partner"
          title="Grow your business with KaamSetu"
          subtitle="Whether you work solo or run a team, there's a place for you on the platform."
        />

        <div className="mt-14 grid sm:grid-cols-3 gap-6">
          {PARTNER_TYPES.map(({ id, icon: Icon, title, description, cta }, index) => (
            <motion.div
              key={id}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.3 }}
              custom={index}
              variants={fadeUp}
              className="card-surface p-8 flex flex-col items-start hover:shadow-card hover:-translate-y-1"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy-800 text-orange-500 text-xl">
                <Icon aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display font-semibold text-lg text-navy-800">{title}</h3>
              <p className="mt-2 text-sm text-navy-500 leading-relaxed flex-1">{description}</p>
              <Button href="#register" variant="secondary" className="mt-6 !py-2.5 text-sm">
                {cta}
              </Button>
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default BecomePartner;
