import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../defaults";
import { estimateTaxiFare, maxRoadKmForFare, straightLineKm, fareBand } from "./fare";
import { summarizeBudget, taxisNeeded, payablePrice, utilizationPercent } from "./budget";
import { aedToUsd, formatAed, usdToAedAmount } from "./money";
import { venueDedupeKey } from "../venues";

const s = DEFAULT_SETTINGS;

describe("taxi fare", () => {
  it("AED 30 buys about 11.4 km of road in free-flowing traffic (Phase 0 gate)", () => {
    const km = maxRoadKmForFare(30, s);
    expect(km).toBeCloseTo(11.42, 2);
    expect(estimateTaxiFare({ roadKm: km }, s).fareAed).toBeCloseTo(30, 2);
  });

  it("about 8.4 km with 5 minutes of waiting and one Salik gate", () => {
    expect(maxRoadKmForFare(30, s, { waitMinutes: 5, salikGates: 1 })).toBeCloseTo(8.45, 2);
  });

  it("applies the minimum fare on short trips", () => {
    expect(estimateTaxiFare({ roadKm: 1 }, s).fareAed).toBe(12);
  });

  it("adds waiting time and Salik", () => {
    // 5 + 2.19*6 + 0.5*4 + 4 = 24.14
    expect(estimateTaxiFare({ roadKm: 6, waitMinutes: 4, salikGates: 1 }, s).fareAed).toBe(24.14);
  });

  it("estimates road distance from straight-line distance and flags it", () => {
    const r = estimateTaxiFare({ straightLineKm: 8 }, s);
    expect(r.roadKm).toBe(10.4);
    expect(r.roadKmEstimated).toBe(true);
    expect(r.fareAed).toBeCloseTo(27.78, 2);
    expect(r.band).toBe("near");
  });

  it("bands fares against the limit", () => {
    expect(fareBand(25, 30)).toBe("under");
    expect(fareBand(25.01, 30)).toBe("near");
    expect(fareBand(30, 30)).toBe("near");
    expect(fareBand(30.01, 30)).toBe("over");
  });

  it("computes straight-line distance (about 1.11 km per 0.01° latitude)", () => {
    expect(straightLineKm(25.0, 55.0, 25.01, 55.0)).toBeCloseTo(1.112, 2);
  });

  it("rejects missing or negative distance", () => {
    expect(() => estimateTaxiFare({}, s)).toThrow();
    expect(() => estimateTaxiFare({ roadKm: -1 }, s)).toThrow();
  });
});

describe("budget", () => {
  const base = {
    headcount: 28,
    budgetPerPersonUsd: 60,
    usdToAed: 3.6725,
    taxiFareOneWayAed: 30,
    peoplePerTaxi: 4,
    returnTripReimbursed: true,
  };

  it("matches the agreed defaults for 28 people", () => {
    const b = summarizeBudget(base);
    expect(b.totalBudgetUsd).toBe(1680);
    expect(b.totalBudgetAed).toBe(6169.8);
    expect(b.perPersonAed).toBe(220.35);
    expect(b.taxis).toBe(7);
    expect(b.transportAed).toBe(420);
    expect(b.transportPerPersonAed).toBe(15);
    expect(b.remainingForVenueAed).toBe(5749.8);
    expect(b.remainingPerPersonAed).toBe(205.35);
  });

  it("halves transport when only one way is reimbursed", () => {
    expect(summarizeBudget({ ...base, returnTripReimbursed: false }).transportAed).toBe(210);
  });

  it("uses an overridden total budget", () => {
    expect(summarizeBudget({ ...base, totalBudgetUsd: 2000 }).totalBudgetAed).toBe(7345);
  });

  it("rounds taxis up", () => {
    expect(taxisNeeded(23, 4)).toBe(6);
    expect(taxisNeeded(0, 4)).toBe(0);
  });

  it("adds the ++ uplift only to ++ prices", () => {
    expect(payablePrice(200, "net", 22)).toBe(200);
    expect(payablePrice(200, "plus_plus", 22)).toBe(244);
  });

  it("computes utilization", () => {
    expect(utilizationPercent(3084.9, 6169.8)).toBe(50);
    expect(utilizationPercent(10, 0)).toBe(0);
  });
});

describe("money", () => {
  it("converts and formats", () => {
    expect(usdToAedAmount(60, 3.6725)).toBe(220.35);
    expect(aedToUsd(220.35, 3.6725)).toBe(60);
    expect(formatAed(6169.8)).toBe("AED 6,169.80");
    expect(formatAed(null)).toBe("—");
  });
});

describe("venue matching", () => {
  it("recognises the same venue written differently", () => {
    expect(venueDedupeKey("Andaz Dubai The Palm", "Palm Jumeirah")).toBe(
      venueDedupeKey("ANDAZ Dubai – The Palm", "Palm Jumeirah")
    );
  });
});
