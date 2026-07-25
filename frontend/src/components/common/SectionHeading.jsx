import { motion } from "framer-motion";
import { fadeUp } from "../../animations/variants";
import { cn } from "../../utils/cn";

/**
 * Standardized eyebrow + heading + subheading block used at the top
 * of every landing page section for visual consistency.
 */
function SectionHeading({ eyebrow, title, subtitle, align = "center", className = "" }) {
  const alignment = align === "center" ? "text-center items-center mx-auto" : "text-left items-start";

  return (
    <motion.div
      className={cn("flex flex-col gap-4 max-w-2xl", alignment, className)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.4 }}
      variants={fadeUp}
    >
      {eyebrow && <span className="section-eyebrow">{eyebrow}</span>}
      <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-navy-800">
        {title}
      </h2>
      {subtitle && <p className="text-base sm:text-lg text-navy-500">{subtitle}</p>}
    </motion.div>
  );
}

export default SectionHeading;
