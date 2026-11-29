/**
 * Recommendation engine — plain code, no AI, so results are exact and repeatable.
 *
 * 1. Hard requirements decide whether an option is eligible at all:
 *    capacity, taxi fare limit, search radius, budget, not previously visited,
 *    mandatory activity types. Each check is "pass", "fail" or "unknown".
 * 2. Six scores (0–100) are combined with the company's weights
 *    (default 30/20/20/15/10/5) into one overall score.
 * 3. Missing information never counts as good: it scores neutral (50) and
 *    lowers the confidence shown next to the score.
 */
import type { RankingWeights } from "./db/schema";
import { estimateTaxiFare, straightLineKm, type FareSettings } from "./calc/fare";
import { payablePrice, round2, taxisNeeded } from "./calc/budget";

export type Check = "pass" | "fail" | "unknown" | "off";

/** How the taxi fare limit is used for an event. */
export type TaxiRule = "strict" | "preference" | "ignore";

/** Something the organizer liked or didn't like ("More like this" / "Not for us"). */
export type Taste = { name: string; descriptor: string | null };

export type RankingRequirements = {
  headcount: number;
  budgetPerPersonAed: number; // everything included (taxis, food, venue, taxes)
  radiusKm: number | null;
  startLat: number | null;
  startLng: number | null;
  categories: string[];
  mandatoryCategories: string[];
  allowRevisits: boolean;
  peoplePerTaxi: number;
  returnTripReimbursed: boolean;
  defaultWaitMinutes: number;
  defaultSalikGates: number;
  defaultUpliftPercent: number; // used when a "++" price has no uplift entered
  taxiRule?: TaxiRule; // default "preference"
  taxiRiders?: number; // people claiming taxis (default: everyone)
  liked?: Taste[];
  disliked?: Taste[];
};

export type RankingCandidate = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  capacityMin: number | null;
  capacityMax: number | null;
  publicRating: number | null;
  publicReviewCount: number | null;
  excluded: boolean;
  categories: string[];
  pricePerPersonAed: number | null;
  priceBasis: "net" | "plus_plus";
  priceUpliftPercent: number | null;
  priceIsEstimate: boolean;
  fareOverrideAed: number | null;
  teamRating: number | null; // past team feedback for this venue
  categoryHistoryRating: number | null; // past team feedback for its activity types
  descriptor?: string | null; // e.g. "Escape room", "Restaurant (italian)"
};

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const parts = (s: string | null | undefined) => {
  const m = norm(s).match(/^(.*?)\s*(?:\((.*)\))?$/);
  return { base: (m?.[1] ?? "").trim(), detail: (m?.[2] ?? "").trim() };
};
/**
 * Same kind of place? Kind must match, and so must the detail (e.g. cuisine):
 *   "Restaurant (italian)" ~ "Restaurant (italian)", "Escape room" ~ "Escape room",
 *   but "Restaurant (arab)" is NOT like "Restaurant (italian)" or a plain "Restaurant".
 */
export function similarKind(a: string | null | undefined, b: string | null | undefined) {
  const x = parts(a);
  const y = parts(b);
  return !!x.base && x.base === y.base && x.detail === y.detail;
}

export type ScoreKey = keyof RankingWeights;

export type RankedOption = {
  id: string;
  eligible: boolean;
  checks: Record<"capacity" | "taxi" | "radius" | "budget" | "notVisited" | "mandatory", Check>;
  distanceKm: number | null;
  roadKm: number | null;
  fareAed: number | null;
  fareIsOverride: boolean;
  travelMinutes: number | null;
  transportPerPersonAed: number | null;
  venuePerPersonAed: number | null;
  costPerPersonAed: number | null;
  totalCostAed: number | null;
  scores: Record<ScoreKey, number>;
  total: number;
  confidence: number; // 0–1: share of scores based on real data
  pros: string[];
  cons: string[];
  concerns: string[];
  failures: string[];
};

/** City driving assumption for the travel-time ESTIMATE (shown with an Estimate badge). */
export const CITY_SPEED_KMH = 30;
export const PICKUP_MINUTES = 5;

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const aed = (n: number) => `AED ${Math.round(n).toLocaleString("en-US")}`;

export function rankOptions(
  req: RankingRequirements,
  cands: RankingCandidate[],
  fare: FareSettings,
  weights: RankingWeights
): RankedOption[] {
  const taxiRule: TaxiRule = req.taxiRule ?? "preference";
  const riders = Math.max(0, Math.min(req.taxiRiders ?? req.headcount, req.headcount));
  const taxis = taxisNeeded(riders, req.peoplePerTaxi);
  const trips = req.returnTripReimbursed ? 2 : 1;
  // When distance is ignored, its weight is shared out over the other criteria.
  const effective = { ...weights, location: taxiRule === "ignore" ? 0 : weights.location };
  const wSum = Object.values(effective).reduce((a, b) => a + b, 0) || 1;

  const ranked = cands.map((c): RankedOption => {
    const pros: string[] = [];
    const cons: string[] = [];
    const concerns: string[] = [];
    const failures: string[] = [];
    let known = 0;

    // --- Distance and taxi fare
    const distanceKm =
      c.lat != null && c.lng != null && req.startLat != null && req.startLng != null
        ? round2(straightLineKm(req.startLat, req.startLng, c.lat, c.lng))
        : null;
    let fareAed: number | null = null;
    let roadKm: number | null = null;
    if (c.fareOverrideAed != null) fareAed = c.fareOverrideAed;
    if (distanceKm != null) {
      const est = estimateTaxiFare(
        { straightLineKm: distanceKm, waitMinutes: req.defaultWaitMinutes, salikGates: req.defaultSalikGates },
        fare
      );
      roadKm = est.roadKm;
      if (fareAed == null) fareAed = est.fareAed;
    }
    const travelMinutes = roadKm != null ? Math.round(PICKUP_MINUTES + (roadKm / CITY_SPEED_KMH) * 60) : null;
    const transportTotal = fareAed != null ? round2(taxis * trips * fareAed) : null;
    const transportPerPersonAed = transportTotal != null ? round2(transportTotal / req.headcount) : null;

    // --- Cost
    const venuePerPersonAed =
      c.pricePerPersonAed != null
        ? payablePrice(c.pricePerPersonAed, c.priceBasis, c.priceUpliftPercent ?? req.defaultUpliftPercent)
        : null;
    const costPerPersonAed = venuePerPersonAed != null ? round2(venuePerPersonAed + (transportPerPersonAed ?? 0)) : null;
    const totalCostAed = costPerPersonAed != null ? round2(costPerPersonAed * req.headcount) : null;

    // --- Hard checks
    const checks: RankedOption["checks"] = {
      capacity: "unknown",
      taxi: "unknown",
      radius: "unknown",
      budget: "unknown",
      notVisited: c.excluded && !req.allowRevisits ? "fail" : "pass",
      mandatory: "pass",
    };
    if (taxiRule === "ignore") {
      checks.taxi = "off";
      checks.radius = "off";
    }
    if (c.capacityMax != null || c.capacityMin != null) {
      const tooSmall = c.capacityMax != null && c.capacityMax < req.headcount;
      const tooBig = c.capacityMin != null && c.capacityMin > req.headcount;
      checks.capacity = tooSmall || tooBig ? "fail" : "pass";
      if (tooSmall) failures.push(`Holds up to ${c.capacityMax} people; the group is ${req.headcount}.`);
      if (tooBig) failures.push(`Needs at least ${c.capacityMin} people; the group is ${req.headcount}.`);
    } else concerns.push("Group size not confirmed — ask the supplier.");

    if (taxiRule !== "ignore") {
      if (fareAed != null) {
        const over = fareAed > fare.taxiLimitOneWayAed;
        if (taxiRule === "strict") {
          checks.taxi = over ? "fail" : "pass";
          if (over) failures.push(`Taxi about ${aed(fareAed)} each way, over the ${aed(fare.taxiLimitOneWayAed)} limit.`);
        } else {
          checks.taxi = over ? "unknown" : "pass";
          if (over) cons.push(`Taxi about ${aed(fareAed)} each way — above the ${aed(fare.taxiLimitOneWayAed)} reimbursement limit.`);
        }
      } else if (riders > 0) concerns.push("Location unknown, so the taxi fare can't be estimated.");

      if (distanceKm != null && req.radiusKm != null) {
        const outside = distanceKm > req.radiusKm;
        if (taxiRule === "strict") {
          checks.radius = outside ? "fail" : "pass";
          if (outside) failures.push(`${distanceKm} km away, outside the ${req.radiusKm} km search radius.`);
        } else {
          checks.radius = outside ? "unknown" : "pass";
          if (outside) cons.push(`${distanceKm} km away — outside the ${req.radiusKm} km search radius.`);
        }
      }
    }

    if (costPerPersonAed != null) {
      checks.budget = costPerPersonAed > req.budgetPerPersonAed ? "fail" : "pass";
      if (checks.budget === "fail")
        failures.push(`About ${aed(costPerPersonAed)} per person including taxis, over the ${aed(req.budgetPerPersonAed)} budget.`);
    } else concerns.push("No price yet — ask the supplier for a group package.");

    // A previous visit is the most important reason, so it is listed first.
    if (checks.notVisited === "fail") failures.unshift("The team has been here before (excluded in company memory).");
    else if (c.excluded) concerns.push("A revisit: the team has been here before.");

    if (req.mandatoryCategories.length) {
      if (!c.categories.length) {
        checks.mandatory = "unknown";
        concerns.push("Activity type not recorded — check it covers the must-haves.");
      } else {
        const missing = req.mandatoryCategories.filter((m) => !c.categories.includes(m));
        checks.mandatory = missing.length ? "fail" : "pass";
        if (missing.length) failures.push(`Doesn't offer the must-have: ${missing.join(", ")}.`);
      }
    }

    // --- Scores
    const scores = {} as Record<ScoreKey, number>;

    // Budget: comfortably under budget is best; over budget drops fast.
    if (costPerPersonAed != null) {
      known++;
      const headroom = (req.budgetPerPersonAed - costPerPersonAed) / req.budgetPerPersonAed;
      scores.budget = headroom >= 0 ? clamp(70 + (30 * Math.min(headroom, 0.3)) / 0.3) : clamp(60 + headroom * 300);
      if (headroom >= 0.15) pros.push(`About ${aed(costPerPersonAed)} per person including taxis — ${Math.round(headroom * 100)}% under budget.`);
      else if (headroom >= 0) pros.push(`Fits the budget at about ${aed(costPerPersonAed)} per person including taxis.`);
      if (c.priceIsEstimate) concerns.push("Price is an estimate — needs supplier confirmation.");
    } else scores.budget = 50;

    // Location: cheaper taxi = better (not used when distance is ignored).
    if (taxiRule === "ignore") scores.location = 50;
    else if (fareAed != null) {
      known++;
      const span = Math.max(fare.taxiLimitOneWayAed - fare.taxiMinFareAed, 1);
      scores.location =
        fareAed <= fare.taxiLimitOneWayAed
          ? clamp(40 + (60 * (fare.taxiLimitOneWayAed - fareAed)) / span)
          : clamp(30 - (fareAed - fare.taxiLimitOneWayAed) * 3);
      if (fareAed <= fare.taxiLimitOneWayAed - 5) pros.push(`Close: taxi about ${aed(fareAed)} each way${travelMinutes ? `, ~${travelMinutes} min` : ""}.`);
      else if (fareAed <= fare.taxiLimitOneWayAed) cons.push(`Taxi about ${aed(fareAed)} each way — near the ${aed(fare.taxiLimitOneWayAed)} limit.`);
    } else scores.location = 50;

    // Team preferences: share of the requested activity types it covers,
    // nudged by what the organizer liked / didn't like in earlier suggestions.
    if (req.categories.length && c.categories.length) {
      known++;
      const matched = req.categories.filter((x) => c.categories.includes(x));
      scores.preferences = (100 * matched.length) / req.categories.length;
      if (matched.length) pros.push(`Matches: ${matched.join(", ")}.`);
      else cons.push("Doesn't match the requested activity types.");
    } else scores.preferences = req.categories.length ? 50 : 70;
    const likedMatch = (req.liked ?? []).find((t) => norm(t.name) !== norm(c.name) && similarKind(t.descriptor, c.descriptor));
    const dislikedMatch = (req.disliked ?? []).find((t) => similarKind(t.descriptor, c.descriptor));
    if (likedMatch) {
      scores.preferences = clamp(scores.preferences + 25);
      pros.push(`Similar to ${likedMatch.name}, which you liked.`);
    }
    if (dislikedMatch) {
      scores.preferences = clamp(scores.preferences - 40);
      cons.push(`Similar to ${dislikedMatch.name}, which you marked “Not for us”.`);
    }

    // Suitability: fits the group size.
    if (checks.capacity !== "unknown") {
      known++;
      scores.suitability = checks.capacity === "pass" ? 100 : 0;
      if (checks.capacity === "pass" && c.capacityMax != null) pros.push(`Takes groups up to ${c.capacityMax}.`);
    } else scores.suitability = 55;

    // Ratings: public rating, adjusted for how many reviews it has.
    if (c.publicRating != null) {
      known++;
      const n = c.publicReviewCount ?? 0;
      const adjusted = (n * c.publicRating + 20 * 4) / (n + 20);
      scores.ratings = clamp(((adjusted - 3) / 2) * 100);
      if (c.publicRating >= 4.5 && n >= 50) pros.push(`Highly rated: ${c.publicRating}★ from ${n} reviews.`);
      if (c.publicRating < 3.8) cons.push(`Mixed public reviews (${c.publicRating}★).`);
    } else scores.ratings = 50;

    // History: what our team thought of this venue or this kind of activity.
    const hist = c.teamRating ?? c.categoryHistoryRating;
    if (hist != null) {
      known++;
      scores.history = clamp(((hist - 1) / 4) * 100);
      if (c.teamRating != null) (hist >= 4 ? pros : cons).push(`Team rated it ${hist.toFixed(1)}★ last time.`);
      else if (hist >= 4) pros.push(`The team enjoyed this type of activity before (${hist.toFixed(1)}★).`);
      else if (hist < 3) cons.push(`The team rated this type of activity ${hist.toFixed(1)}★ before.`);
    } else scores.history = 50;

    const total = round2(
      (Object.keys(effective) as ScoreKey[]).reduce((a, k) => a + effective[k] * scores[k], 0) / wSum
    );
    const eligible = !Object.values(checks).includes("fail");
    return {
      id: c.id,
      eligible,
      checks,
      distanceKm,
      roadKm,
      fareAed,
      fareIsOverride: c.fareOverrideAed != null,
      travelMinutes,
      transportPerPersonAed,
      venuePerPersonAed,
      costPerPersonAed,
      totalCostAed,
      scores: Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Math.round(v)])) as Record<ScoreKey, number>,
      total,
      confidence: round2(known / 6),
      pros,
      cons,
      concerns,
      failures,
    };
  });

  // Eligible options first (best score first), then the rest.
  return ranked.sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.total - a.total);
}

/** The one-line reason shown under each option. */
export function explain(o: RankedOption, rank: number): string {
  if (!o.eligible) return `Not recommended: ${o.failures[0] ?? "doesn't meet a requirement"}`;
  const strengths = o.pros.slice(0, 2).join(" ");
  const caveat = o.confidence < 0.5 ? " Several details are still unknown, so this ranking may change once suppliers reply." : "";
  return `#${rank} with ${Math.round(o.total)}/100. ${strengths}${caveat}`.trim();
}
