/**
 * Company defaults agreed in the blueprint (section 10).
 * These seed the Settings page; everything here is editable in the app.
 *
 * Sources for the taxi tariff: Dubai Taxi (dubaitaxi.ae) and RTA — starting fare
 * AED 5 (daytime street hail), AED 2.19 per km, minimum fare AED 12 (street) /
 * AED 13 (app), waiting AED 0.50 per minute, Salik AED 4 per gate.
 * Exchange rate: the dirham is pegged at 3.6725 AED per USD.
 */
import type { RankingWeights } from "./db/schema";

export const DEFAULT_WEIGHTS: RankingWeights = {
  budget: 30,
  location: 20,
  preferences: 20,
  suitability: 15,
  ratings: 10,
  history: 5,
};

/** Quick priority presets for an event (each adds up to 100). */
export const PRIORITY_PRESETS: Record<string, { label: string; hint: string; weights: RankingWeights | null }> = {
  company: { label: "Company default", hint: "The weights in Settings", weights: null },
  budget: { label: "Budget first", hint: "Best value for money; distance hardly matters", weights: { budget: 50, location: 5, preferences: 20, suitability: 10, ratings: 10, history: 5 } },
  experience: { label: "Experience first", hint: "What the team will enjoy most", weights: { budget: 25, location: 5, preferences: 30, suitability: 10, ratings: 20, history: 10 } },
  nearby: { label: "Close to the office", hint: "Short trips, low taxi costs", weights: { budget: 25, location: 40, preferences: 15, suitability: 10, ratings: 5, history: 5 } },
};

export const WEIGHT_LABELS: Record<keyof RankingWeights, string> = {
  budget: "Budget compatibility",
  location: "Location & taxi cost",
  preferences: "Team preferences",
  suitability: "Activity suitability",
  ratings: "Ratings & reviews",
  history: "Past team feedback",
};

export const DEFAULT_SETTINGS = {
  id: 1,
  companyName: "Samsung SDS",
  officeAddress: "Butterfly Building, Dubai Media City, Dubai, UAE",
  officeLat: null as number | null,
  officeLng: null as number | null,
  officeLocationConfirmed: false,
  defaultHeadcount: 28,
  usdToAed: 3.6725,
  budgetPerPersonUsd: 60,
  taxiStartFareAed: 5,
  taxiPerKmAed: 2.19,
  taxiWaitPerMinAed: 0.5,
  taxiSalikPerGateAed: 4,
  taxiMinFareAed: 12,
  taxiLimitOneWayAed: 30,
  peoplePerTaxi: 4,
  returnTripReimbursed: true,
  roadDistanceFactor: 1.3,
  defaultWaitMinutes: 0,
  defaultSalikGates: 0,
  defaultRadiusKm: 8,
  excludeVisitedByDefault: true,
  rankingWeights: DEFAULT_WEIGHTS,
};

export const ACTIVITY_CATEGORIES = [
  "Team building",
  "Outdoor",
  "Indoor",
  "Sports & recreation",
  "Workshops & learning",
  "Adventure",
  "Restaurants & dining",
  "Entertainment & leisure",
  "Private event spaces",
  "Other",
] as const;
