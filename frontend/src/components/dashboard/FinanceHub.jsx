import { useState } from "react";
import { Tabs } from "./ui";
import FinancialDashboardPanel from "./FinancialDashboardPanel";
import SettlementPanel from "./SettlementPanel";
import WorkerPayoutsPanel from "./WorkerPayoutsPanel";

const TABS = [
  { id: "reports", label: "Reports & revenue" },
  { id: "settlements", label: "Cash settlements" },
  { id: "payouts", label: "Worker payouts" },
];

/** One Finance section instead of three separate sidebar entries. */
function FinanceHub() {
  const [tab, setTab] = useState("reports");
  return (
    <div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === "reports" && <FinancialDashboardPanel />}
      {tab === "settlements" && <SettlementPanel />}
      {tab === "payouts" && <WorkerPayoutsPanel />}
    </div>
  );
}

export default FinanceHub;
