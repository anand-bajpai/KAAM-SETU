import {
  FiAlertCircle,
  FiBriefcase,
  FiClock,
  FiCreditCard,
  FiDollarSign,
  FiLayers,
  FiPercent,
  FiShield,
  FiUserCheck,
  FiUserPlus,
  FiUsers,
} from "react-icons/fi";
import { StatCard } from "./ui";
import { formatCount, formatMoney, formatMoneyCompact } from "./format";

/**
 * KPI cards — reads only from the `stats` object returned by
 * GET /admin/dashboard; never recalculates anything client-side.
 * Booking counts moved to the "Booking pipeline" bar in the
 * overview panel (5 near-identical number cards → 1 visual).
 */
function DashboardKpiCards({ stats }) {
  if (!stats) return null;

  const isGlobal = stats.scope === "global";
  const { users, workers, complaints, payments, commission } = stats;

  const money = (label, amount, icon, tone) => ({
    label,
    value: formatMoneyCompact(amount),
    title: formatMoney(amount),
    icon,
    tone,
  });

  const cards = isGlobal
    ? [
        money("Total revenue", stats.revenue?.total, FiDollarSign, "green"),
        money("Platform commission", stats.revenue?.platformCommission, FiPercent, "orange"),
        money("Worker earnings", stats.revenue?.workerEarnings, FiBriefcase, "blue"),
        money("Pending commission", commission?.pending, FiClock, "amber"),
        money("Cash settlement pending", stats.cashSettlement?.pending, FiCreditCard, "amber"),
        { label: "Total users", value: formatCount(users?.total), icon: FiUsers, tone: "navy" },
        { label: "Total workers", value: formatCount(workers?.total), icon: FiBriefcase, tone: "navy" },
        { label: "Active workers", value: formatCount(workers?.active), icon: FiUserCheck, tone: "green" },
        { label: "Pending verification", value: formatCount(workers?.pending), icon: FiShield, tone: "amber" },
        { label: "Open complaints", value: formatCount(complaints?.open), icon: FiAlertCircle, tone: "red" },
        { label: "Admins", value: formatCount(stats.admins?.total), icon: FiUserPlus, tone: "purple" },
        {
          label: "Services",
          value: formatCount(stats.services?.total),
          sub: `${formatCount(stats.services?.active)} active`,
          icon: FiLayers,
          tone: "blue",
        },
      ]
    : [
        { label: "Total users", value: formatCount(users?.total), icon: FiUsers, tone: "navy" },
        { label: "Total workers", value: formatCount(workers?.total), icon: FiBriefcase, tone: "navy" },
        { label: "Active workers", value: formatCount(workers?.active), icon: FiUserCheck, tone: "green" },
        { label: "Pending verification", value: formatCount(workers?.pending), icon: FiShield, tone: "amber" },
        { label: "Open complaints", value: formatCount(complaints?.open), icon: FiAlertCircle, tone: "red" },
        { label: "Pending payments", value: formatCount(payments?.pending), icon: FiClock, tone: "amber" },
        { label: "Cash payments pending", value: formatCount(payments?.cashPending), icon: FiCreditCard, tone: "amber" },
        money("Commission pending", commission?.pending, FiPercent, "orange"),
      ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
      {cards.map((c) => (
        <StatCard key={c.label} {...c} />
      ))}
    </div>
  );
}

export default DashboardKpiCards;
