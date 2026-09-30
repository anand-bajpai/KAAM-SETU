import { motion } from "framer-motion";
import { FiStar } from "react-icons/fi";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { TESTIMONIALS } from "../constants";
import { fadeUp } from "../animations/variants";

function Testimonials() {
  return (
    <section className="section-y">
      <Container>
        <SectionHeading
          eyebrow="Testimonials"
          title="Loved by customers across India"
          subtitle="Real stories from real bookings."
        />

        <div className="mt-8 sm:mt-10 swipe-row sm:grid-cols-3 sm:gap-4 lg:gap-6">
          {TESTIMONIALS.map((testimonial, index) => (
            <motion.figure
              key={testimonial.id}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.3 }}
              custom={index}
              variants={fadeUp}
              className="card-surface p-5 sm:p-7 flex flex-col hover:shadow-card"
            >
              <div className="flex gap-1 text-orange-500" aria-label={`${testimonial.rating} out of 5 stars`}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <FiStar key={i} className={i < testimonial.rating ? "fill-orange-500" : "opacity-20"} />
                ))}
              </div>

              <blockquote className="mt-4 text-sm text-navy-600 leading-relaxed flex-1">
                “{testimonial.quote}”
              </blockquote>

              <figcaption className="mt-6 flex items-center gap-3">
                <img
                  src={testimonial.image}
                  alt=""
                  className="h-10 w-10 rounded-full object-cover"
                  loading="lazy"
                  width={40}
                  height={40}
                />
                <div>
                  <p className="font-display font-semibold text-sm text-navy-800">{testimonial.name}</p>
                  <p className="text-xs text-navy-400">{testimonial.city}</p>
                </div>
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default Testimonials;
