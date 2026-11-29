import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { ComingInPhase, PageHeader } from "@/components/ui";
import { BudgetCalculator } from "./calculator";

export const metadata = { title: "Budget & reports" };

export default async function BudgetPage() {
  await requireUser();
  const s = await getSettings();
  return (
    <>
      <PageHeader
        title="Budget calculator"
        description="Check whether a venue fits the budget once taxis to and from the venue are included. Amounts in AED, with USD at the rate in Settings."
      />
      <BudgetCalculator
        d={{
          headcount: s.defaultHeadcount,
          budgetPerPersonUsd: s.budgetPerPersonUsd,
          usdToAed: s.usdToAed,
          peoplePerTaxi: s.peoplePerTaxi,
          returnTripReimbursed: s.returnTripReimbursed,
          defaultWaitMinutes: s.defaultWaitMinutes,
          defaultSalikGates: s.defaultSalikGates,
          taxiStartFareAed: s.taxiStartFareAed,
          taxiPerKmAed: s.taxiPerKmAed,
          taxiWaitPerMinAed: s.taxiWaitPerMinAed,
          taxiSalikPerGateAed: s.taxiSalikPerGateAed,
          taxiMinFareAed: s.taxiMinFareAed,
          taxiLimitOneWayAed: s.taxiLimitOneWayAed,
          roadDistanceFactor: s.roadDistanceFactor,
        }}
      />
      <div className="mt-6">
        <ComingInPhase
          phase="Phase 6"
          title="Reports"
          points={["Spending per quarter and per person", "Estimated vs quoted vs actual", "Excel and PDF export"]}
        />
      </div>
    </>
  );
}
