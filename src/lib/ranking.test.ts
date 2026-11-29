import { describe, expect, it } from "vitest";
import { rankOptions, explain, type RankingCandidate, type RankingRequirements } from "./ranking";
import { DEFAULT_SETTINGS, DEFAULT_WEIGHTS } from "./defaults";

const office = { lat: 25.0935, lng: 55.1516 };
const req: RankingRequirements = {
  headcount: 28,
  budgetPerPersonAed: 220.35,
  radiusKm: 8,
  startLat: office.lat,
  startLng: office.lng,
  categories: ["Team building", "Restaurants & dining"],
  mandatoryCategories: [],
  allowRevisits: false,
  peoplePerTaxi: 4,
  returnTripReimbursed: true,
  defaultWaitMinutes: 0,
  defaultSalikGates: 0,
  defaultUpliftPercent: 22,
};
// 0.01° latitude ≈ 1.11 km
const at = (km: number) => ({ lat: office.lat + km / 111.2, lng: office.lng });
const base = (over: Partial<RankingCandidate>): RankingCandidate => ({
  id: "x",
  name: "X",
  ...at(3),
  capacityMin: null,
  capacityMax: 60,
  publicRating: null,
  publicReviewCount: null,
  excluded: false,
  categories: ["Team building"],
  pricePerPersonAed: 150,
  priceBasis: "net",
  priceUpliftPercent: null,
  priceIsEstimate: false,
  fareOverrideAed: null,
  teamRating: null,
  categoryHistoryRating: null,
  ...over,
});

describe("hard requirements", () => {
  it("passes a close, affordable venue that fits the group", () => {
    const [o] = rankOptions(req, [base({})], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    expect(o.eligible).toBe(true);
    expect(Object.values(o.checks).every((c) => c === "pass" || c === "unknown")).toBe(true);
    // 3 km straight → 3.9 km road → 5 + 2.19×3.9 = 13.54; 7 taxis × 2 × 13.54 / 28 = 6.77 pp
    expect(o.fareAed).toBeCloseTo(13.54, 1);
    expect(o.transportPerPersonAed).toBeCloseTo(6.77, 1);
    expect(o.costPerPersonAed).toBeCloseTo(156.77, 1);
  });

  it("fails on taxi limit, radius, capacity, budget, previous visit and must-haves", () => {
    const opts = rankOptions(
      { ...req, mandatoryCategories: ["Outdoor"], taxiRule: "strict" },
      [
        base({ id: "far", ...at(10) }),
        base({ id: "small", capacityMax: 20, categories: ["Outdoor"] }),
        base({ id: "pricey", pricePerPersonAed: 200, priceBasis: "plus_plus", categories: ["Outdoor"] }),
        base({ id: "been", excluded: true, categories: ["Outdoor"] }),
        base({ id: "indoor", categories: ["Indoor"] }),
      ],
      DEFAULT_SETTINGS,
      DEFAULT_WEIGHTS
    );
    const by = Object.fromEntries(opts.map((o) => [o.id, o]));
    expect(by.far.checks.taxi).toBe("fail");
    expect(by.far.checks.radius).toBe("fail");
    expect(by.small.checks.capacity).toBe("fail");
    expect(by.pricey.checks.budget).toBe("fail"); // 200 + 22% = 244 > 220.35
    expect(by.been.checks.notVisited).toBe("fail");
    expect(by.indoor.checks.mandatory).toBe("fail");
    expect(opts.every((o) => !o.eligible)).toBe(true);
    expect(explain(by.small, 1)).toContain("Holds up to 20");
    expect(explain(by.been, 1)).toContain("been here before");
  });

  it("allows revisits when the event says so, with a concern", () => {
    const [o] = rankOptions({ ...req, allowRevisits: true }, [base({ excluded: true })], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    expect(o.eligible).toBe(true);
    expect(o.concerns.join(" ")).toContain("revisit");
  });

  it("treats missing data as unknown, not as a pass, and lowers confidence", () => {
    const [o] = rankOptions(req, [base({ lat: null, lng: null, capacityMax: null, pricePerPersonAed: null, categories: [] })], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    expect(o.checks.taxi).toBe("unknown");
    expect(o.checks.capacity).toBe("unknown");
    expect(o.checks.budget).toBe("unknown");
    expect(o.eligible).toBe(true);
    expect(o.confidence).toBe(0);
    expect(o.scores.budget).toBe(50);
    expect(o.concerns.length).toBeGreaterThanOrEqual(3);
  });

  it("uses a checked taxi fare instead of the estimate", () => {
    const [o] = rankOptions(req, [base({ ...at(9), fareOverrideAed: 28 })], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    expect(o.fareAed).toBe(28);
    expect(o.fareIsOverride).toBe(true);
    expect(o.checks.taxi).toBe("pass");
  });
});

describe("taxi rules and who claims taxis", () => {
  const far = base({ id: "far", ...at(10), pricePerPersonAed: 150 });

  it("preference (default): a far venue is NOT ruled out, just noted and scored lower", () => {
    const [o] = rankOptions(req, [far], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    expect(o.eligible).toBe(true);
    expect(o.checks.taxi).toBe("unknown");
    expect(o.cons.join(" ")).toContain("above the AED 30 reimbursement limit");
    expect(o.scores.location).toBeLessThan(40);
  });

  it("strict: a far venue is ruled out", () => {
    const [o] = rankOptions({ ...req, taxiRule: "strict" }, [far], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    expect(o.eligible).toBe(false);
    expect(o.checks.taxi).toBe("fail");
  });

  it("ignore: distance plays no part in the score", () => {
    const near = base({ id: "near", ...at(0.5), pricePerPersonAed: 150 });
    const [a, b] = ["near", "far"].map((id) =>
      rankOptions({ ...req, taxiRule: "ignore", taxiRiders: 0 }, [id === "near" ? near : far], DEFAULT_SETTINGS, DEFAULT_WEIGHTS)[0]
    );
    expect(a.checks.taxi).toBe("off");
    expect(a.total).toBe(b.total);
  });

  it("only counts taxis for the people who claim them", () => {
    const all = rankOptions(req, [base({})], DEFAULT_SETTINGS, DEFAULT_WEIGHTS)[0];
    const eight = rankOptions({ ...req, taxiRiders: 8 }, [base({})], DEFAULT_SETTINGS, DEFAULT_WEIGHTS)[0];
    const none = rankOptions({ ...req, taxiRiders: 0 }, [base({})], DEFAULT_SETTINGS, DEFAULT_WEIGHTS)[0];
    // 2 taxis × 2 trips × 13.54 / 28 people = 1.93 per person
    expect(eight.transportPerPersonAed).toBeCloseTo(1.93, 1);
    expect(none.transportPerPersonAed).toBe(0);
    expect(all.transportPerPersonAed!).toBeGreaterThan(eight.transportPerPersonAed!);
  });

  it("budget-first priorities put the cheaper option ahead of the nearer one", () => {
    const cheapFar = base({ id: "cheapFar", ...at(9), pricePerPersonAed: 90 });
    const nearPricey = base({ id: "nearPricey", ...at(0.5), pricePerPersonAed: 200 });
    const budgetFirst = { budget: 50, location: 5, preferences: 20, suitability: 10, ratings: 10, history: 5 };
    expect(rankOptions(req, [cheapFar, nearPricey], DEFAULT_SETTINGS, budgetFirst)[0].id).toBe("cheapFar");
  });
});

describe("more like this / not for us", () => {
  it("lifts similar options and lowers disliked kinds, with an explanation", () => {
    const r = { ...req, liked: [{ name: "Clueless Escape Rooms", descriptor: "Escape room" }], disliked: [{ name: "Vapiano", descriptor: "Restaurant (italian)" }] };
    const escape = base({ id: "escape", descriptor: "Escape room" });
    const italian = base({ id: "italian", descriptor: "Restaurant (italian)" });
    const plain = base({ id: "plain", descriptor: "Bowling" });
    const by = Object.fromEntries(rankOptions(r, [escape, italian, plain], DEFAULT_SETTINGS, DEFAULT_WEIGHTS).map((o) => [o.id, o]));
    expect(by.escape.total).toBeGreaterThan(by.plain.total);
    expect(by.italian.total).toBeLessThan(by.plain.total);
    expect(by.escape.pros.join(" ")).toContain("Similar to Clueless Escape Rooms");
    expect(by.italian.cons.join(" ")).toContain("Not for us");
  });

  it("only matches the same kind and the same cuisine", async () => {
    const { similarKind } = await import("./ranking");
    expect(similarKind("Restaurant (italian)", "restaurant (Italian)")).toBe(true);
    expect(similarKind("Escape room", "Escape room")).toBe(true);
    expect(similarKind("Restaurant", "Restaurant (arab)")).toBe(false);
    expect(similarKind("Restaurant (arab)", "Restaurant (italian)")).toBe(false);
    expect(similarKind("Escape room", "Bowling")).toBe(false);
    expect(similarKind(null, "Bowling")).toBe(false);
  });

  it("doesn't call a liked venue similar to itself", () => {
    const r = { ...req, liked: [{ name: "Clueless Escape Rooms", descriptor: "Escape room" }] };
    const [o] = rankOptions(r, [base({ name: "Clueless Escape Rooms", descriptor: "Escape room" })], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    expect(o.pros.join(" ")).not.toContain("Similar to");
  });
});

describe("ordering and scores", () => {
  it("ranks cheaper + closer + better-reviewed higher, eligible first", () => {
    const opts = rankOptions(
      req,
      [
        base({ id: "ok", ...at(6), pricePerPersonAed: 200, publicRating: 4.0, publicReviewCount: 30 }),
        base({ id: "best", ...at(2), pricePerPersonAed: 120, publicRating: 4.7, publicReviewCount: 900, teamRating: 4.5 }),
        base({ id: "out", capacityMax: 10 }),
      ],
      DEFAULT_SETTINGS,
      DEFAULT_WEIGHTS
    );
    expect(opts.map((o) => o.id)).toEqual(["best", "ok", "out"]);
    expect(opts[0].total).toBeGreaterThan(opts[1].total);
    expect(opts[0].pros.join(" ")).toMatch(/under budget/);
  });

  it("respects custom weights", () => {
    const cheapFar = base({ id: "cheapFar", ...at(7), pricePerPersonAed: 80 });
    const closePricey = base({ id: "closePricey", ...at(0.5), pricePerPersonAed: 205 });
    const budgetFirst = rankOptions(req, [cheapFar, closePricey], DEFAULT_SETTINGS, { budget: 90, location: 10, preferences: 0, suitability: 0, ratings: 0, history: 0 });
    const locationFirst = rankOptions(req, [cheapFar, closePricey], DEFAULT_SETTINGS, { budget: 10, location: 90, preferences: 0, suitability: 0, ratings: 0, history: 0 });
    expect(budgetFirst[0].id).toBe("cheapFar");
    expect(locationFirst[0].id).toBe("closePricey");
  });

  it("keeps every score within 0–100", () => {
    const opts = rankOptions(req, [base({ pricePerPersonAed: 5000, ...at(40), publicRating: 1, publicReviewCount: 5000, teamRating: 1 })], DEFAULT_SETTINGS, DEFAULT_WEIGHTS);
    for (const v of Object.values(opts[0].scores)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });
});
