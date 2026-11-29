import "server-only";
import { and, asc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { getDb } from "./db/client";
import { eventCandidates, events, feedback, researchSignals, venueFacts, venues } from "./db/schema";
import { getSettings, type Settings } from "./settings";
import { rankOptions, type RankingRequirements, type TaxiRule, type Taste } from "./ranking";
import { summarizeBudget, round2 } from "./calc/budget";
import { isUuid } from "./validation";

/** Default "++" uplift when a quote doesn't say (service + municipality + VAT); editable per option. */
export const DEFAULT_PLUS_PLUS_UPLIFT = 22;

export type PlanningEvent = typeof events.$inferSelect;

export const taxiRuleOf = (e: PlanningEvent): TaxiRule => (e.taxiRule === "strict" || e.taxiRule === "ignore" ? e.taxiRule : "preference");

export function requirementsFor(e: PlanningEvent, s: Settings): RankingRequirements & { budgetTotalAed: number; venueBudgetPerPersonAed: number; transportAed: number; taxis: number } {
  const headcount = e.headcount ?? s.defaultHeadcount;
  const perPersonUsd = e.totalBudgetUsd != null ? e.totalBudgetUsd / headcount : e.budgetPerPersonUsd ?? s.budgetPerPersonUsd;
  const budget = summarizeBudget({
    headcount,
    budgetPerPersonUsd: perPersonUsd,
    usdToAed: s.usdToAed,
    taxiFareOneWayAed: e.maxTaxiFareAed ?? s.taxiLimitOneWayAed,
    peoplePerTaxi: s.peoplePerTaxi,
    returnTripReimbursed: s.returnTripReimbursed,
    taxiRiders: e.taxiRiders,
  });
  return {
    transportAed: budget.transportAed,
    taxis: budget.taxis,
    taxiRule: taxiRuleOf(e),
    taxiRiders: e.taxiRiders ?? headcount,
    headcount,
    budgetPerPersonAed: budget.perPersonAed,
    budgetTotalAed: budget.totalBudgetAed,
    venueBudgetPerPersonAed: budget.remainingPerPersonAed,
    radiusKm: e.radiusKm ?? s.defaultRadiusKm,
    startLat: e.startLat ?? s.officeLat,
    startLng: e.startLng ?? s.officeLng,
    categories: e.activityCategories,
    mandatoryCategories: e.mandatoryCategories,
    allowRevisits: e.allowRevisits,
    peoplePerTaxi: s.peoplePerTaxi,
    returnTripReimbursed: s.returnTripReimbursed,
    defaultWaitMinutes: s.defaultWaitMinutes,
    defaultSalikGates: s.defaultSalikGates,
    defaultUpliftPercent: DEFAULT_PLUS_PLUS_UPLIFT,
  };
}

export function fareSettingsFor(e: PlanningEvent, s: Settings) {
  return { ...s, taxiLimitOneWayAed: e.maxTaxiFareAed ?? s.taxiLimitOneWayAed };
}

/** Past team ratings: per venue, and per activity type (from completed events). */
async function teamHistory() {
  const db = await getDb();
  const rows = await db
    .select({ venueId: feedback.venueId, rating: feedback.rating, cats: events.activityCategories })
    .from(feedback)
    .innerJoin(events, eq(feedback.eventId, events.id))
    .where(isNotNull(feedback.rating));
  const byVenue = new Map<string, number[]>();
  const byCategory = new Map<string, number[]>();
  for (const r of rows) {
    if (r.venueId) byVenue.set(r.venueId, [...(byVenue.get(r.venueId) ?? []), r.rating!]);
    for (const c of r.cats) byCategory.set(c, [...(byCategory.get(c) ?? []), r.rating!]);
  }
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  return {
    venue: (id: string) => (byVenue.has(id) ? round2(avg(byVenue.get(id)!)) : null),
    categories: (cats: string[]) => {
      const all = cats.flatMap((c) => byCategory.get(c) ?? []);
      return all.length ? round2(avg(all)) : null;
    },
  };
}

export async function loadPlanning(eventId: string) {
  if (!isUuid(eventId)) return null;
  const db = await getDb();
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event) return null;
  const s = await getSettings();
  const rows = await db
    .select({ c: eventCandidates, v: venues })
    .from(eventCandidates)
    .innerJoin(venues, eq(eventCandidates.venueId, venues.id))
    .where(eq(eventCandidates.eventId, eventId))
    .orderBy(asc(eventCandidates.createdAt));
  const facts = rows.length
    ? await db.select().from(venueFacts).where(inArray(venueFacts.venueId, rows.map((r) => r.v.id)))
    : [];
  const hist = await teamHistory();
  const signals = await db.select().from(researchSignals).where(eq(researchSignals.eventId, eventId)).orderBy(asc(researchSignals.createdAt));
  const taste = (kind: string): Taste[] => signals.filter((x) => x.kind === kind).map((x) => ({ name: x.name, descriptor: x.descriptor }));
  const req = { ...requirementsFor(event, s), liked: taste("like"), disliked: taste("dislike") };
  const weights = event.rankingWeights ?? s.rankingWeights;

  const active = rows.filter((r) => r.c.supplierStatus !== "rejected");
  const ranked = rankOptions(
    req,
    active.map(({ c, v }) => ({
      id: c.id,
      name: v.name,
      lat: v.lat,
      lng: v.lng,
      capacityMin: v.capacityMin,
      capacityMax: v.capacityMax,
      publicRating: v.rating,
      publicReviewCount: v.reviewCount,
      excluded: v.excludeFromRecommendations,
      categories: v.categories,
      pricePerPersonAed: c.pricePerPersonAed,
      priceBasis: c.priceBasis,
      priceUpliftPercent: c.priceUpliftPercent,
      priceIsEstimate: c.priceSource === "ai_estimate",
      fareOverrideAed: c.fareOverrideAed,
      teamRating: hist.venue(v.id),
      categoryHistoryRating: hist.categories(v.categories),
      descriptor: v.type,
    })),
    fareSettingsFor(event, s),
    weights
  );
  const byId = new Map(rows.map((r) => [r.c.id, r]));
  const options = ranked.map((o) => ({ ...o, ...byId.get(o.id)!, facts: facts.filter((f) => f.venueId === byId.get(o.id)!.v.id) }));
  const rejected = rows.filter((r) => r.c.supplierStatus === "rejected");
  return { event, settings: s, req, options, rejected, weights, signals };
}

export type PlanningData = NonNullable<Awaited<ReturnType<typeof loadPlanning>>>;
export type PlanningOption = PlanningData["options"][number];

/** Names for the research brief and map search: venues to avoid, and ones already on the list. */
export async function researchContext(eventId: string) {
  const db = await getDb();
  const excluded = await db.select({ name: venues.name, key: venues.dedupeKey, externalId: venues.externalId }).from(venues).where(eq(venues.excludeFromRecommendations, true));
  const considered = await db
    .select({ name: venues.name, key: venues.dedupeKey, externalId: venues.externalId })
    .from(eventCandidates)
    .innerJoin(venues, eq(eventCandidates.venueId, venues.id))
    .where(eq(eventCandidates.eventId, eventId));
  const library = await db.select({ id: venues.id, name: venues.name, area: venues.area, excluded: venues.excludeFromRecommendations }).from(venues).orderBy(asc(venues.name));
  return { excluded, considered, library };
}

export async function activeEvent() {
  const db = await getDb();
  const [e] = await db
    .select()
    .from(events)
    .where(and(ne(events.status, "completed"), ne(events.status, "archived"), ne(events.status, "cancelled")))
    .orderBy(asc(events.createdAt))
    .limit(1);
  if (!e) return null;
  const cands = await db.select({ shortlisted: eventCandidates.shortlisted, status: eventCandidates.supplierStatus }).from(eventCandidates).where(eq(eventCandidates.eventId, e.id));
  return { event: e, options: cands.filter((c) => c.status !== "rejected").length, shortlisted: cands.filter((c) => c.shortlisted).length };
}
