import { motion } from "framer-motion";
import { FiStar, FiMapPin, FiCheckCircle } from "react-icons/fi";
import { Link } from "react-router-dom";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { FEATURED_WORKERS } from "../constants";
import { fadeUp } from "../animations/variants";

function WorkerCard({ worker, index }) {
  return (
    <motion.article
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.3 }}
      custom={index}
      variants={fadeUp}
      className="card-surface overflow-hidden hover:shadow-card hover:-translate-y-1"
    >
      <div className="relative h-40 sm:h-44">
        <img
          src={worker.image}
          alt={`${worker.name}, ${worker.profession} in ${worker.city}`}
          className="h-full w-full object-cover"
          loading="lazy"
          width={400}
          height={192}
        />
        {worker.verified && (
          <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-navy-700">
            <FiCheckCircle className="text-orange-500" /> Verified
          </span>
        )}
      </div>

      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display font-semibold text-navy-800">{worker.name}</h3>
            <p className="text-sm text-navy-500">{worker.profession}</p>
          </div>
          <span className="flex items-center gap-1 text-sm font-semibold text-navy-800">
            <FiStar className="text-orange-500" /> {Number(worker.rating).toFixed(1)}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-navy-500">
          <span className="flex items-center gap-1">
            <FiMapPin /> {worker.city}
          </span>
          <span>{worker.experience} experience</span>
        </div>

        <Link
          to={`/workers/search?q=${encodeURIComponent(worker.profession)}&city=${encodeURIComponent(worker.city)}`}
          className="btn-secondary mt-4 w-full !py-2.5 text-sm"
        >
          Book Now
        </Link>
      </div>
    </motion.article>
  );
}

function FeaturedWorkers() {
  return (
    <section id="featured-workers" className="section-y">
      <Container>
        <SectionHeading
          eyebrow="Featured Workers"
          title="Meet a few of our top-rated pros"
          subtitle="Handpicked professionals with outstanding track records across India."
        />

        <div className="mt-8 sm:mt-10 swipe-row sm:grid-cols-2 lg:grid-cols-4 sm:gap-6">
          {FEATURED_WORKERS.map((worker, index) => (
            <WorkerCard key={worker.id} worker={worker} index={index} />
          ))}
        </div>

        <div className="mt-6 text-center">
          <Link to="/workers/search" className="btn-ghost text-sm font-semibold text-orange-600">
            Browse all workers →
          </Link>
        </div>
      </Container>
    </section>
  );
}

export default FeaturedWorkers;
