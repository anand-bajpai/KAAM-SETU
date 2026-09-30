import { FiStar, FiUser, FiHeadphones } from "react-icons/fi";
import { MdOutlineLocationCity } from "react-icons/md";
import Container from "../components/common/Container";
import { useCountUp } from "../hooks/useCountUp";
import { useScrollReveal } from "../hooks/useScrollReveal";

const ITEMS = [
  { icon: FiStar, label: "Happy Customers", value: 50000, suffix: "+", tone: "bg-orange-100 text-orange-500", num: "text-orange-500" },
  { icon: FiUser, label: "Verified Professionals", value: 10000, suffix: "+", tone: "bg-blue-100 text-blue-600", num: "text-navy-600" },
  { icon: MdOutlineLocationCity, label: "Cities Covered", value: 500, suffix: "+", tone: "bg-emerald-100 text-emerald-600", num: "text-navy-600" },
  { icon: FiStar, label: "Average Rating", value: 4.8, decimals: 1, star: true, tone: "bg-amber-100 text-amber-500", num: "text-orange-500" },
  { icon: FiHeadphones, label: "Customer Support", text: "24/7", tone: "bg-violet-100 text-violet-600", num: "text-navy-600" },
];

function Stat({ icon: Icon, label, value = 0, suffix = "", decimals = 0, star, text, tone, num }) {
  const [ref, visible] = useScrollReveal({ threshold: 0.4 });
  const count = useCountUp(value, visible, 1800, decimals);
  return (
    <div ref={ref} className="flex items-center gap-3 sm:gap-4">
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl sm:h-14 sm:w-14 sm:text-2xl ${tone}`}>
        <Icon aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className={`font-display text-2xl font-bold sm:text-3xl ${num}`}>
          {text ??
            count.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
          {suffix}
          {star && <span className="ml-1 text-orange-500">★</span>}
        </p>
        <p className="text-xs text-navy-600 sm:text-sm">{label}</p>
      </div>
    </div>
  );
}

function Statistics() {
  return (
    <section className="bg-orange-50/70 py-6 sm:py-8" aria-label="KaamSetu in numbers">
      <Container>
        <div className="grid grid-cols-1 gap-5 min-[420px]:grid-cols-2 lg:grid-cols-5 lg:divide-x lg:divide-navy-100 lg:gap-0">
          {ITEMS.map((it) => (
            <div key={it.label} className="lg:px-6 first:lg:pl-0 last:lg:pr-0">
              <Stat {...it} />
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default Statistics;
