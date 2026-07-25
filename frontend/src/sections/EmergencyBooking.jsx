import { motion } from "framer-motion";
import { FiPhoneCall, FiZap } from "react-icons/fi";
import Container from "../components/common/Container";
import Button from "../components/common/Button";
import { CONTACT } from "../constants";
import { fadeUp } from "../animations/variants";

function EmergencyBooking() {
  return (
    <section id="emergency" className="py-16 sm:py-20">
      <Container>
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.4 }}
          variants={fadeUp}
          className="relative overflow-hidden rounded-[2rem] bg-navy-800 px-8 py-14 sm:px-14 sm:py-16"
        >
          <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-orange-500/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-orange-500/10 blur-3xl" />

          <div className="relative flex flex-col lg:flex-row items-center justify-between gap-8">
            <div className="text-center lg:text-left">
              <span className="inline-flex items-center gap-2 rounded-full bg-orange-500/15 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-orange-400">
                <FiZap /> Emergency Booking
              </span>
              <h2 className="mt-5 text-3xl sm:text-4xl font-bold text-white max-w-lg">
                Urgent repair? Get help in 30 minutes.
              </h2>
              <p className="mt-3 text-navy-300 max-w-md">
                Available 24/7 for electrical faults, plumbing leaks, and other emergencies across
                serviceable cities.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <Button href={`tel:${CONTACT.emergencyPhone}`} variant="secondary" icon={FiPhoneCall} className="!border-white !text-white hover:!bg-white hover:!text-navy-800">
                Call {CONTACT.emergencyPhone}
              </Button>
              <Button href="#top" variant="primary">
                Book Now
              </Button>
            </div>
          </div>
        </motion.div>
      </Container>
    </section>
  );
}

export default EmergencyBooking;
