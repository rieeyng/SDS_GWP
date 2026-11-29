/**
 * Budget arithmetic. All amounts in AED unless the name says USD.
 *
 * The per-person budget (default USD 60 = AED 220.35) covers EVERYTHING:
 * taxis, food, activities, venue fees, service charges and VAT.
 * Taxis are reserved first; the rest is what a venue can cost.
 */

export type BudgetInput = {
  headcount: number;
  budgetPerPersonUsd: number;
  usdToAed: number;
  /** Override the total (USD); otherwise per-person × headcount. */
  totalBudgetUsd?: number | null;
  taxiFareOneWayAed: number;
  peoplePerTaxi: number;
  returnTripReimbursed: boolean;
  /** How many people claim reimbursed taxis (default: everyone). */
  taxiRiders?: number | null;
};

export type BudgetSummary = {
  totalBudgetUsd: number;
  totalBudgetAed: number;
  perPersonAed: number;
  taxis: number;
  tripsPerTaxi: number;
  transportAed: number;
  transportPerPersonAed: number;
  remainingForVenueAed: number;
  remainingPerPersonAed: number;
};

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function taxisNeeded(headcount: number, peoplePerTaxi: number) {
  if (headcount <= 0) return 0;
  if (peoplePerTaxi <= 0) throw new Error("People per taxi must be at least 1");
  return Math.ceil(headcount / peoplePerTaxi);
}

export function summarizeBudget(i: BudgetInput): BudgetSummary {
  const totalBudgetUsd = i.totalBudgetUsd ?? i.budgetPerPersonUsd * i.headcount;
  const totalBudgetAed = round2(totalBudgetUsd * i.usdToAed);
  const riders = Math.max(0, Math.min(i.taxiRiders ?? i.headcount, i.headcount));
  const taxis = taxisNeeded(riders, i.peoplePerTaxi);
  const tripsPerTaxi = i.returnTripReimbursed ? 2 : 1;
  const transportAed = round2(taxis * tripsPerTaxi * i.taxiFareOneWayAed);
  const remainingForVenueAed = round2(totalBudgetAed - transportAed);
  const hc = Math.max(i.headcount, 1);
  return {
    totalBudgetUsd: round2(totalBudgetUsd),
    totalBudgetAed,
    perPersonAed: round2(totalBudgetAed / hc),
    taxis,
    tripsPerTaxi,
    transportAed,
    transportPerPersonAed: round2(transportAed / hc),
    remainingForVenueAed,
    remainingPerPersonAed: round2(remainingForVenueAed / hc),
  };
}

/**
 * Converts a venue price to the real amount payable.
 * Dubai prices are often quoted "++": before service charge, municipality fee and VAT.
 * The uplift percentage is entered per quote, because it varies by venue.
 */
export function payablePrice(price: number, basis: "net" | "plus_plus", upliftPercent: number) {
  return basis === "net" ? round2(price) : round2(price * (1 + upliftPercent / 100));
}

/** How much of the budget is used, as a percentage (can exceed 100). */
export function utilizationPercent(spentAed: number, budgetAed: number) {
  if (budgetAed <= 0) return 0;
  return round2((spentAed / budgetAed) * 100);
}
