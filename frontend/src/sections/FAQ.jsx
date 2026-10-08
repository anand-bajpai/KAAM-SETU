import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FiPlus } from "react-icons/fi";
import Container from "../components/common/Container";
import SectionHeading from "../components/common/SectionHeading";
import { FAQS as ALL_FAQS } from "../constants";
import { useShowWorkerPromos } from "../hooks/useShowWorkerPromos";
import { fadeUp } from "../animations/variants";
import { cn } from "../utils/cn";

function FAQItem({ faq, isOpen, onToggle, index }) {
  const panelId = `faq-panel-${faq.id}`;
  const buttonId = `faq-button-${faq.id}`;

  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.4 }}
      custom={index}
      variants={fadeUp}
      className="card-surface overflow-hidden"
    >
      <h3>
        <button
          id={buttonId}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
        >
          <span className="font-display font-semibold text-navy-800">{faq.question}</span>
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-50 text-navy-700 transition-transform duration-300",
              isOpen && "rotate-45 bg-orange-500 text-white"
            )}
          >
            <FiPlus />
          </span>
        </button>
      </h3>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={panelId}
            role="region"
            aria-labelledby={buttonId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <p className="px-6 pb-5 text-sm text-navy-500 leading-relaxed">{faq.answer}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function FAQ() {
  const showWorkerPromos = useShowWorkerPromos();
  const FAQS = ALL_FAQS.filter((f) => showWorkerPromos || !f.workerOnly);
  const [openId, setOpenId] = useState(FAQS[0]?.id ?? null);

  return (
    <section id="faq" className="section-y">
      <Container className="max-w-3xl">
        <SectionHeading
          eyebrow="FAQ"
          title="Frequently asked questions"
          subtitle="Everything you need to know before your first booking."
        />

        <div className="mt-8 flex flex-col gap-3">
          {FAQS.map((faq, index) => (
            <FAQItem
              key={faq.id}
              faq={faq}
              index={index}
              isOpen={openId === faq.id}
              onToggle={() => setOpenId((prev) => (prev === faq.id ? null : faq.id))}
            />
          ))}
        </div>
      </Container>
    </section>
  );
}

export default FAQ;
