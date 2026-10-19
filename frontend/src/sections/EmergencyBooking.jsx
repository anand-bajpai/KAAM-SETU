import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { FiPhoneCall, FiZap } from "react-icons/fi";
import Container from "../components/common/Container";
import Button from "../components/common/Button";
import { CONTACT } from "../constants";
import { fadeUp } from "../animations/variants";

function EmergencyBooking() {
  return (
    <section id="emergency" className="py-6 sm:py-10">
      <Container>
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.4 }}
          variants={fadeUp}
          className="relative overflow-hidden rounded-[2rem] bg-navy-800 px-5 py-8 sm:px-10 sm:py-10"
        >
          <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-orange-500/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-orange-500/10 blur-3xl" />

          <div className="relative flex flex-col lg:flex-row items-center justify-between gap-8">
            <div className="text-center lg:text-left">
              <span className="inline-flex items-center gap-2 rounded-full bg-orange-500/15 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-orange-400">
                <FiZap /> Emergency Booking
              </span>
              <h2 className="mt-4 text-2xl sm:text-3xl font-bold text-white max-w-lg">
                Need an urgent repair?
              </h2>
              <p className="mt-3 text-navy-300 max-w-md">
                Book an approved professional for electrical faults, plumbing leaks and other urgent repairs. Availability depends on workers in your city.
              </p>
            </div>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Button href={`tel:${CONTACT.emergencyPhone}`} variant="secondary" icon={FiPhoneCall} className="!border-white !text-white hover:!bg-white hover:!text-navy-800">
                Call {CONTACT.emergencyPhone}
              </Button>
              <Link to="/workers/search" className="btn-primary">
                Book Now
              </Link>
            </div>
          </div>
        </motion.div>
      </Container>
    </section>
  );
}

export default EmergencyBooking;
