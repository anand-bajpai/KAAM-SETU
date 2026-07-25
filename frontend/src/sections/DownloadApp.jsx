import { motion } from "framer-motion";
import { FaGooglePlay, FaApple } from "react-icons/fa";
import Container from "../components/common/Container";
import { fadeUp, slideInLeft, slideInRight } from "../animations/variants";

function DownloadApp() {
  return (
    <section className="py-20 sm:py-28 bg-navy-50/50">
      <Container>
        <div className="rounded-[2rem] bg-navy-800 overflow-hidden grid lg:grid-cols-2 items-center">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={slideInLeft}
            className="px-8 py-14 sm:px-14"
          >
            <span className="section-eyebrow bg-orange-500/15 text-orange-400">Get The App</span>
            <h2 className="mt-5 text-3xl sm:text-4xl font-bold text-white">
              Book workers on the go
            </h2>
            <p className="mt-3 text-navy-300 max-w-md">
              Download the KaamSetu app for faster bookings, real-time tracking, and exclusive
              app-only offers.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <a
                href="#"
                className="flex items-center gap-3 rounded-xl bg-white/10 border border-white/10 px-5 py-3 text-white hover:bg-white/20 transition-colors"
              >
                <FaGooglePlay className="text-xl" />
                <div className="text-left leading-tight">
                  <p className="text-[10px] text-navy-300">Get it on</p>
                  <p className="text-sm font-semibold">Google Play</p>
                </div>
              </a>
              <a
                href="#"
                className="flex items-center gap-3 rounded-xl bg-white/10 border border-white/10 px-5 py-3 text-white hover:bg-white/20 transition-colors"
              >
                <FaApple className="text-xl" />
                <div className="text-left leading-tight">
                  <p className="text-[10px] text-navy-300">Download on the</p>
                  <p className="text-sm font-semibold">App Store</p>
                </div>
              </a>
            </div>
          </motion.div>

          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={slideInRight}
            className="flex justify-center lg:justify-end px-8 pb-14 lg:pb-0 lg:pr-14"
          >
            <motion.div variants={fadeUp} className="rounded-2xl bg-white p-5 shadow-card">
              <img
                src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=https://kaamsetu.in/app"
                alt="QR code to download the KaamSetu app"
                width={180}
                height={180}
                loading="lazy"
              />
              <p className="mt-2 text-center text-xs text-navy-500">Scan to download</p>
            </motion.div>
          </motion.div>
        </div>
      </Container>
    </section>
  );
}

export default DownloadApp;
