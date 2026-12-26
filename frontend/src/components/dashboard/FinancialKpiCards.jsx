import { FiBriefcase, FiCheckCircle, FiClock, FiCreditCard, FiDollarSign, FiGlobe, FiPercent, FiTrendingUp } from "react-icons/fi";
import { StatCard } from "./ui";
import { formatMoney, formatMoneyCompact } from "./format";

/**
 * Spec section 3/19 KPI card set. Reads only from the `lifetime` +
 * `current` blocks of the overview response — never recalculates
 * anything client-side (spec section 29).
 */
function FinancialKpiCards({ overview }) {
  if (!overview) return null;
  const { lifetime, current } = overview;

  const money = (label, amount, icon, tone) => ({
    label,
    value: formatMoneyCompact(amount),
    title: formatMoney(amount),
    icon,
    tone,
  });

  const cards = [
    money("Total revenue", lifetime.totalRevenue, FiDollarSign, "green"),
    money("Platform commission", lifetime.platformCommission, FiPercent, "orange"),
    money("Worker earnings", lifetime.workerEarnings, FiBriefcase, "blue"),
    { label: "Paid jobs", value: lifetime.paidJobs?.toLocaleString("en-IN") ?? "—", icon: FiCheckCircle, tone: "navy" },
    money("Cash revenue", lifetime.cashRevenue, FiCreditCard, "slate"),
    money("Online revenue", lifetime.onlineRevenue, FiGlobe, "purple"),
    money("Commission due", current.commissionDue, FiClock, "amber"),
    money("Commission settled", current.commissionSettled, FiTrendingUp, "green"),
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
      {cards.map((c) => (
        <StatCard key={c.label} {...c} />
      ))}
    </div>
  );
}

export default FinancialKpiCards;
