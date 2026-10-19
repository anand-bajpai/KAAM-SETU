import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { FiStar, FiMapPin, FiCheckCircle } from "react-icons/fi";
import { Link } from "react-router-dom";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { searchWorkers } from "../services/workerService";
import { fadeUp } from "../animations/variants";

/**
 * Live data only (Phase 4). Workers come from the public search endpoint, which lists
 * admin-approved professionals and returns no private fields. Nothing here is invented:
 * no photos, no ratings, and no counts are shown unless the API returned them.
 */

const FEATURED_LIMIT = 4;

function initials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function WorkerCard({ worker, index }) {
  const category = Array.isArray(worker.categories) && worker.categories.length > 0 ? worker.categories[0] : "";
  const hasReviews = Number(worker.reviewCount) > 0;
  const completed = Number(worker.completedJobs) || 0;

  return (
    <motion.article
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.3 }}
      custom={index}
      variants={fadeUp}
      className="card-surface overflow-hidden hover:shadow-card hover:-translate-y-1"
    >
      <div className="flex h-32 items-center justify-center bg-orange-50 sm:h-36">
        <span
          aria-hidden="true"
          className="flex h-16 w-16 items-center justify-center rounded-full bg-white font-display text-xl font-bold text-navy-700 shadow-sm"
        >
          {initials(worker.name)}
        </span>
      </div>
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate font-display font-semibold text-navy-800">{worker.name}</h3>
            {category && <p className="text-sm capitalize text-navy-500">{category}</p>}
          </div>
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-navy-800">
            <FiStar className="text-orange-500" aria-hidden="true" />
            {hasReviews ? Number(worker.rating).toFixed(1) : "New"}
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-navy-500">
          <span className="flex min-w-0 items-center gap-1">
            <FiMapPin aria-hidden="true" />
            <span className="truncate">{worker.city}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <FiCheckCircle className="text-orange-500" aria-hidden="true" />
            Admin-approved
          </span>
        </div>
        {completed > 0 && <p className="mt-2 text-xs text-navy-500">{completed} completed jobs</p>}
        <Link
          to={`/workers/search?q=${encodeURIComponent(category)}&city=${encodeURIComponent(worker.city || "")}`}
          className="btn-secondary mt-4 w-full !py-2.5 text-sm"
        >
          View professionals
        </Link>
      </div>
    </motion.article>
  );
}

function FeaturedWorkers() {
  const [state, setState] = useState({ status: "loading", workers: [] });

  useEffect(() => {
    let cancelled = false;
    searchWorkers({ sort: "rating", limit: FEATURED_LIMIT })
      .then((data) => {
        if (cancelled) return;
        const workers = Array.isArray(data?.workers) ? data.workers : [];
        setState({ status: workers.length > 0 ? "ready" : "empty", workers });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error", workers: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section id="featured-workers" className="section-y">
      <Container>
        <SectionHeading
          eyebrow="Professionals"
          title="Approved professionals on KaamSetu"
          subtitle="Each profile is reviewed by a KaamSetu admin before it is listed."
        />

        {state.status === "loading" && (
          <p className="mt-8 text-center text-sm text-navy-500" role="status">
            Loading professionals…
          </p>
        )}

        {state.status === "error" && (
          <p className="mt-8 text-center text-sm text-navy-600" role="alert">
            We could not load professionals right now. Please try again shortly.
          </p>
        )}

        {state.status === "empty" && (
          <p className="mt-8 text-center text-sm text-navy-600">
            No approved professionals are listed yet. Search by service to see the latest.
          </p>
        )}

        {state.status === "ready" && (
          <div className="mt-8 swipe-row sm:grid-cols-2 lg:grid-cols-4 sm:gap-6 sm:mt-10">
            {state.workers.map((worker, index) => (
              <WorkerCard key={String(worker.id || worker._id)} worker={worker} index={index} />
            ))}
          </div>
        )}

        <div className="mt-6 text-center">
          <Link to="/workers/search" className="btn-ghost text-sm font-semibold text-orange-600">
            Browse all professionals →
          </Link>
        </div>
      </Container>
    </section>
  );
}

export default FeaturedWorkers;
