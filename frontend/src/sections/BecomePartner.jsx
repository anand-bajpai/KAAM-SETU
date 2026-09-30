import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { FiCheckCircle } from "react-icons/fi";
import Container from "../components/common/Container";
import { fadeUp } from "../animations/variants";

const PERKS = ["Steady bookings in your city", "Get paid securely, every job", "Free to join — no joining fee"];

function BecomePartner() {
  return (
    <section id="become-partner" className="section-y !pt-0">
      <Container>
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.3 }}
          variants={fadeUp}
          className="flex flex-col gap-6 rounded-[2rem] border border-navy-100 bg-gradient-to-br from-orange-50 to-white p-6 sm:p-10 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="max-w-xl">
            <span className="section-eyebrow">Become a Partner</span>
            <h2 className="mt-3 text-2xl sm:text-3xl font-bold text-navy-800 text-balance">
              Skilled at your trade? Grow with KaamSetu.
            </h2>
            <ul className="mt-4 flex flex-col gap-2 text-sm text-navy-600 sm:flex-row sm:flex-wrap sm:gap-x-6">
              {PERKS.map((perk) => (
                <li key={perk} className="flex items-center gap-2">
                  <FiCheckCircle className="shrink-0 text-orange-500" aria-hidden="true" />
                  {perk}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <Link to="/register-worker" className="btn-primary">
              Apply as Worker
            </Link>
            <Link to="/login" className="btn-secondary">
              Already a partner? Login
            </Link>
          </div>
        </motion.div>
      </Container>
    </section>
  );
}

export default BecomePartner;
