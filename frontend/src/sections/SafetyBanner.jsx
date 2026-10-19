import { Link } from "react-router-dom";
import { FiArrowRight } from "react-icons/fi";
import { HiShieldCheck } from "react-icons/hi2";
import Container from "../components/common/Container";

function SafetyBanner() {
  return (
    <section className="bg-navy-800 py-6" aria-label="Safety">
      <Container className="flex flex-col items-center justify-between gap-4 text-center md:flex-row md:text-left">
        <div className="flex flex-col items-center gap-4 md:flex-row">
          <HiShieldCheck className="text-5xl text-navy-200" aria-hidden="true" />
          <div>
            <h2 className="font-display text-lg font-semibold !text-white">Your Safety is Our Priority</h2>
            <p className="mt-1 text-xs text-navy-200 sm:text-sm">
              Every professional is reviewed by a KaamSetu admin before their profile goes live. Only admin-approved professionals appear in search.
            </p>
          </div>
        </div>
        <Link
          to="/about"
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-orange-500 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-orange-600"
        >
          Know More About Safety <FiArrowRight aria-hidden="true" />
        </Link>
      </Container>
    </section>
  );
}

export default SafetyBanner;
