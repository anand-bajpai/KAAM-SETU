import Container from "../components/common/Container";
import { STATS } from "../constants";
import { useCountUp } from "../hooks/useCountUp";
import { useScrollReveal } from "../hooks/useScrollReveal";

function StatItem({ label, value, suffix, decimals = 0 }) {
  const [ref, isVisible] = useScrollReveal({ threshold: 0.5 });
  const count = useCountUp(value, isVisible, 2000, decimals);

  return (
    <div ref={ref} className="text-center">
      <p className="font-display text-4xl sm:text-5xl font-extrabold text-white">
        {count.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
        <span className="text-orange-400">{suffix}</span>
      </p>
      <p className="mt-2 text-sm text-navy-300">{label}</p>
    </div>
  );
}

function Statistics() {
  return (
    <section className="bg-navy-800 py-16 sm:py-20">
      <Container>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-10">
          {STATS.map((stat) => (
            <StatItem key={stat.id} {...stat} />
          ))}
        </div>
      </Container>
    </section>
  );
}

export default Statistics;
