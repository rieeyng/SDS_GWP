"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { decisions, eventCandidates, events, researchSignals, venueFacts, venues } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { venueDedupeKey } from "@/lib/venues";
import { ACTIVITY_CATEGORIES, PRIORITY_PRESETS } from "@/lib/defaults";
import { validateResearch, type ResearchVenue } from "@/lib/research";
import { descriptorOf } from "@/lib/osm";
import { QUARTERS, firstError, isUuid, optDate, optInt, optNum, optText, reqText } from "@/lib/validation";
import type { FormState } from "./types";

const EDITORS = ["admin", "organizer"] as const;
const CATS = ACTIVITY_CATEGORIES as readonly string[];

// ---------- Event requirements (wizard + edit) ----------

const reqSchema = z
  .object({
    quarter: z.enum(QUARTERS, { error: "Choose a quarter." }),
    year: z.coerce.number({ error: "Enter the year." }).int().min(2020, "Year looks wrong.").max(2100, "Year looks wrong."),
    name: optText(200),
    preferredDate: optDate("Preferred date"),
    alt1: optDate("Alternative date"),
    alt2: optDate("Alternative date"),
    durationHours: optNum("Duration", 0.5, 24),
    headcount: z.coerce.number({ error: "Enter the number of participants." }).int().min(1, "At least 1 participant.").max(5000),
    startAddress: reqText("Starting point", 300),
    startLat: optNum("Latitude", -90, 90),
    startLng: optNum("Longitude", -180, 180),
    preferredArea: optText(100),
    radiusKm: z.coerce.number({ error: "Enter a search radius." }).min(0.5, "Radius must be at least 0.5 km.").max(50, "Radius must be at most 50 km."),
    maxTaxiFareAed: z.coerce.number({ error: "Enter the taxi limit." }).min(5, "Taxi limit looks too low.").max(500),
    transportNotes: optText(500),
    budgetPerPersonUsd: z.coerce.number({ error: "Enter the budget per person." }).min(1, "Budget per person must be more than 0.").max(100000),
    minBudgetPerPersonUsd: optNum("Minimum budget", 0, 100000),
    totalBudgetUsd: optNum("Total budget", 1, 10_000_000),
    instructions: optText(2000),
    tasteNotes: optText(2000),
    taxiRule: z.enum(["strict", "preference", "ignore"]).default("preference"),
    taxiRiders: optInt("People claiming taxis", 0, 5000),
  })
  .refine((v) => v.minBudgetPerPersonUsd == null || v.minBudgetPerPersonUsd <= v.budgetPerPersonUsd, { message: "Minimum budget can't be above the maximum." })
  .refine((v) => (v.startLat == null) === (v.startLng == null), { message: "Starting point needs both latitude and longitude." })
  .refine((v) => v.taxiRiders == null || v.taxiRiders <= v.headcount, { message: "People claiming taxis can't be more than the participants." });

function readRequirements(formData: FormData) {
  const parsed = reqSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) } as const;
  const d = parsed.data;
  const categories = formData.getAll("activityCategories").map(String).filter((c) => CATS.includes(c));
  const mandatory = formData.getAll("mandatoryCategories").map(String).filter((c) => categories.includes(c));
  const includes = formData.getAll("budgetIncludes").map(String).filter((c) => ["food", "transport", "venue", "activities", "taxes"].includes(c));
  return {
    values: {
      name: d.name ?? `${d.quarter} ${d.year} Team Activity`,
      quarter: d.quarter,
      year: d.year,
      preferredDate: d.preferredDate,
      alternativeDates: [d.alt1, d.alt2].filter((x): x is string => !!x),
      durationHours: d.durationHours,
      headcount: d.headcount,
      startAddress: d.startAddress,
      startLat: d.startLat,
      startLng: d.startLng,
      preferredArea: d.preferredArea,
      radiusKm: d.radiusKm,
      maxTaxiFareAed: d.maxTaxiFareAed,
      transportNotes: d.transportNotes,
      budgetPerPersonUsd: d.budgetPerPersonUsd,
      minBudgetPerPersonUsd: d.minBudgetPerPersonUsd,
      totalBudgetUsd: d.totalBudgetUsd,
      budgetIncludes: includes,
      activityCategories: categories,
      mandatoryCategories: mandatory,
      instructions: d.instructions,
      tasteNotes: d.tasteNotes,
      taxiRule: d.taxiRule,
      taxiRiders: d.taxiRiders,
      allowRevisits: formData.get("allowRevisits") === "on",
    },
  } as const;
}

export async function createPlannedEvent(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const r = readRequirements(formData);
  if ("error" in r) return { error: r.error };
  const db = await getDb();
  const [e] = await db.insert(events).values({ ...r.values, status: "researching", createdById: me.id }).returning({ id: events.id });
  await audit(me.id, "event_planned", { type: "event", id: e.id }, { name: r.values.name });
  revalidatePath("/", "layout");
  redirect(`/events/${e.id}?tab=research&created=1`);
}

export async function updateRequirements(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const id = formData.get("id");
  if (!isUuid(id)) return { error: "Event not found." };
  const r = readRequirements(formData);
  if ("error" in r) return { error: r.error };
  const db = await getDb();
  await db.update(events).set({ ...r.values, updatedAt: new Date() }).where(eq(events.id, id));
  await audit(me.id, "requirements_updated", { type: "event", id }, { name: r.values.name });
  revalidatePath(`/events/${id}`);
  return { ok: true, message: "Requirements saved. Rankings are updated." };
}

// ---------- Adding options ----------

type VenueSeed = {
  name: string;
  area: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  type: string | null;
  categories: string[];
  website: string | null;
  phone: string | null;
  email: string | null;
  capacityMin: number | null;
  capacityMax: number | null;
  rating: number | null;
  reviewCount: number | null;
  externalId: string | null;
};

/**
 * Finds the venue in the library (by map ID, then name + area) or creates it.
 * Existing details are only filled in where empty — never overwritten — and
 * every new fact is recorded with its source.
 */
async function upsertVenue(seed: VenueSeed, source: "osm" | "website", sourceUrl: string | null) {
  const db = await getDb();
  const key = venueDedupeKey(seed.name, seed.area);
  let [v] = seed.externalId ? await db.select().from(venues).where(eq(venues.externalId, seed.externalId)) : [];
  if (!v) [v] = await db.select().from(venues).where(eq(venues.dedupeKey, key));
  const fields = ["address", "lat", "lng", "type", "website", "phone", "email", "capacityMin", "capacityMax", "rating", "reviewCount", "externalId"] as const;
  if (!v) {
    [v] = await db.insert(venues).values({ ...seed, dedupeKey: key }).returning();
    await recordFacts(v.id, seed, fields, source, sourceUrl);
    return { venue: v, created: true };
  }
  const fill: Record<string, unknown> = {};
  for (const f of fields) if (v[f] == null && seed[f] != null) fill[f] = seed[f];
  if (!v.area && seed.area) fill.area = seed.area;
  if (seed.categories.length) fill.categories = [...new Set([...v.categories, ...seed.categories])];
  if (Object.keys(fill).length) {
    await db.update(venues).set({ ...fill, updatedAt: new Date() }).where(eq(venues.id, v.id));
    await recordFacts(v.id, fill as Partial<VenueSeed>, fields.filter((f) => f in fill), source, sourceUrl);
  }
  return { venue: { ...v, ...fill }, created: false };
}

async function recordFacts(venueId: string, seed: Partial<VenueSeed>, fields: readonly string[], source: "osm" | "website", sourceUrl: string | null) {
  const db = await getDb();
  const rows = fields
    .filter((f) => f !== "externalId" && seed[f as keyof VenueSeed] != null)
    .map((f) => ({ venueId, field: f, value: String(seed[f as keyof VenueSeed]), source, sourceUrl }));
  if (rows.length) await db.insert(venueFacts).values(rows);
}

async function addCandidate(eventId: string, venueId: string, extra: Partial<typeof eventCandidates.$inferInsert> = {}) {
  const db = await getDb();
  const [existing] = await db
    .select({ id: eventCandidates.id })
    .from(eventCandidates)
    .where(and(eq(eventCandidates.eventId, eventId), eq(eventCandidates.venueId, venueId)));
  if (existing) return false;
  await db.insert(eventCandidates).values({ eventId, venueId, ...extra });
  return true;
}

const placeSchema = z.object({
  osmId: z.string().regex(/^(node|way|relation)\/\d+$/),
  osmUrl: z.url(),
  name: z.string().min(1).max(200),
  kind: z.string().max(100),
  categories: z.array(z.string()).max(20),
  lat: z.number().min(22).max(27),
  lng: z.number().min(51).max(57),
  address: z.string().max(500).nullable(),
  area: z.string().max(100).nullable(),
  phone: z.string().max(80).nullable(),
  website: z.string().max(500).nullable(),
  email: z.string().max(200).nullable(),
  cuisine: z.string().max(200).nullable(),
  openingHours: z.string().max(300).nullable(),
  capacity: z.number().int().positive().nullable(),
});

/** Adds places found on OpenStreetMap to the event's comparison. */
export async function addMapPlaces(eventId: string, places: unknown): Promise<{ error?: string; added?: number; skipped?: number }> {
  const me = await requireUser([...EDITORS]);
  if (!isUuid(eventId)) return { error: "Event not found." };
  const parsed = z.array(placeSchema).min(1).max(60).safeParse(places);
  if (!parsed.success) return { error: "Select between 1 and 60 places." };
  let added = 0;
  for (const p of parsed.data) {
    const email = p.email && z.email().safeParse(p.email).success ? p.email : null;
    const { venue } = await upsertVenue(
      {
        name: p.name,
        area: p.area,
        address: p.address,
        lat: p.lat,
        lng: p.lng,
        type: descriptorOf(p),
        categories: p.categories.filter((c) => CATS.includes(c)),
        website: p.website,
        phone: p.phone,
        email,
        capacityMin: null,
        capacityMax: p.capacity,
        rating: null,
        reviewCount: null,
        externalId: `osm:${p.osmId}`,
      },
      "osm",
      p.osmUrl
    );
    if (await addCandidate(eventId, venue.id, { origin: "osm", notes: p.openingHours ? `Opening hours (OpenStreetMap): ${p.openingHours}` : null })) added++;
  }
  await audit(me.id, "options_added", { type: "event", id: eventId }, { source: "OpenStreetMap", added });
  revalidatePath(`/events/${eventId}`);
  return { added, skipped: parsed.data.length - added };
}

export type ResearchPreviewRow = {
  index: number;
  status: "ok" | "error";
  name: string;
  errors: string[];
  warnings: string[];
  match: "new" | "library" | "excluded" | "already";
  venue?: ResearchVenue;
};

async function annotateResearch(eventId: string, text: string) {
  const { error, rows } = validateResearch(text, CATS);
  if (error) return { error, rows: [] as ResearchPreviewRow[] };
  const db = await getDb();
  const all = await db.select({ id: venues.id, key: venues.dedupeKey, excluded: venues.excludeFromRecommendations }).from(venues);
  const cands = await db.select({ venueId: eventCandidates.venueId }).from(eventCandidates).where(eq(eventCandidates.eventId, eventId));
  const inEvent = new Set(cands.map((c) => c.venueId));
  return {
    rows: rows.map((r): ResearchPreviewRow => {
      let match: ResearchPreviewRow["match"] = "new";
      if (r.venue) {
        const v = all.find((x) => x.key === venueDedupeKey(r.venue!.name, r.venue!.area));
        if (v) match = inEvent.has(v.id) ? "already" : v.excluded ? "excluded" : "library";
      }
      return { index: r.index, status: r.status, name: r.rawName, errors: r.errors, warnings: r.warnings, match, venue: r.venue };
    }),
  };
}

/** Step 1: check Claude's answer. Nothing is saved. */
export async function previewResearch(eventId: string, text: string) {
  await requireUser([...EDITORS]);
  if (!isUuid(eventId)) return { error: "Event not found.", rows: [] };
  if (text.length > 200_000) return { error: "The pasted text is too long.", rows: [] };
  return annotateResearch(eventId, text);
}

/** Step 2: add the checked venues (re-validated here) to the comparison. */
export async function commitResearch(eventId: string, text: string): Promise<{ error?: string; added?: number; skipped?: number }> {
  const me = await requireUser([...EDITORS]);
  if (!isUuid(eventId)) return { error: "Event not found." };
  const { error, rows } = await annotateResearch(eventId, text);
  if (error) return { error };
  const good = rows.filter((r) => r.status === "ok" && r.venue && r.match !== "already");
  let added = 0;
  for (const r of good) {
    const v = r.venue!;
    const { venue } = await upsertVenue(
      {
        name: v.name,
        area: v.area,
        address: v.address,
        lat: v.lat,
        lng: v.lng,
        type: v.type,
        categories: v.categories,
        website: v.website ?? v.bookingUrl,
        phone: v.phone,
        email: v.email,
        capacityMin: v.capacityMin,
        capacityMax: v.capacityMax,
        rating: v.publicRating,
        reviewCount: v.publicReviewCount,
        externalId: null,
      },
      "website",
      v.sourceUrls[0] ?? null
    );
    const ok = await addCandidate(eventId, venue.id, {
      origin: "claude_import",
      pricePerPersonAed: v.pricePerPersonAed,
      priceBasis: v.priceBasis === "plus_plus" ? "plus_plus" : "net",
      priceSource: v.pricePerPersonAed == null ? null : v.priceIsEstimate ? "ai_estimate" : "website",
      priceSourceUrl: v.priceSourceUrl,
      packageDetails: v.packageDetails,
      notes: [v.whyItFits, v.priceBasis === "unknown" && v.pricePerPersonAed != null ? "Price basis (net or ++) not stated — confirm with supplier." : null, `Sources: ${v.sourceUrls.join(" ")}`]
        .filter(Boolean)
        .join("\n"),
    });
    if (ok) added++;
  }
  await audit(me.id, "options_added", { type: "event", id: eventId }, { source: "Research import", added });
  revalidatePath(`/events/${eventId}`);
  return { added, skipped: rows.length - added };
}

export async function addFromLibrary(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const eventId = formData.get("eventId");
  const venueId = formData.get("venueId");
  if (!isUuid(eventId) || !isUuid(venueId)) return { error: "Choose a venue." };
  const ok = await addCandidate(eventId, venueId, { origin: "library" });
  if (!ok) return { error: "That venue is already in the comparison." };
  await audit(me.id, "options_added", { type: "event", id: eventId }, { source: "Venue library", venueId });
  revalidatePath(`/events/${eventId}`);
  return { ok: true, message: "Added to the comparison." };
}

// ---------- Editing, shortlisting, rejecting ----------

const optionSchema = z.object({
  id: z.string().refine(isUuid),
  eventId: z.string().refine(isUuid),
  pricePerPersonAed: optNum("Price per person", 0, 100000),
  priceBasis: z.enum(["net", "plus_plus"]).default("net"),
  priceUpliftPercent: optNum("++ uplift", 0, 100),
  priceSource: z.enum(["", "manual", "website", "ai_estimate", "supplier_quote"]).default(""),
  priceSourceUrl: z.preprocess((v) => (v === "" ? null : v), z.url("Price source must be a web address.").nullable()),
  packageDetails: optText(1000),
  fareOverrideAed: optNum("Checked taxi fare", 0, 1000),
  capacityMin: optInt("Minimum group size", 0, 100000),
  capacityMax: optInt("Maximum group size", 0, 100000),
  lat: optNum("Latitude", 22, 27),
  lng: optNum("Longitude", 51, 57),
  notes: optText(4000),
});

export async function updateOption(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const parsed = optionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  if ((d.lat == null) !== (d.lng == null)) return { error: "Enter both latitude and longitude, or neither." };
  if (d.capacityMin != null && d.capacityMax != null && d.capacityMin > d.capacityMax) return { error: "Minimum group size can't be above the maximum." };
  if (d.pricePerPersonAed != null && !d.priceSource) return { error: "Say where the price comes from." };
  const db = await getDb();
  const [c] = await db.select().from(eventCandidates).where(and(eq(eventCandidates.id, d.id), eq(eventCandidates.eventId, d.eventId)));
  if (!c) return { error: "Option not found." };
  await db
    .update(eventCandidates)
    .set({
      pricePerPersonAed: d.pricePerPersonAed,
      priceBasis: d.priceBasis,
      priceUpliftPercent: d.priceBasis === "plus_plus" ? d.priceUpliftPercent : null,
      priceSource: d.pricePerPersonAed == null ? null : (d.priceSource as "manual" | "website" | "ai_estimate" | "supplier_quote"),
      priceSourceUrl: d.priceSourceUrl,
      packageDetails: d.packageDetails,
      fareOverrideAed: d.fareOverrideAed,
      notes: d.notes,
      updatedAt: new Date(),
    })
    .where(eq(eventCandidates.id, d.id));
  const cats = formData.getAll("categories").map(String).filter((x) => CATS.includes(x));
  await db
    .update(venues)
    .set({ capacityMin: d.capacityMin, capacityMax: d.capacityMax, lat: d.lat, lng: d.lng, categories: cats, updatedAt: new Date() })
    .where(eq(venues.id, c.venueId));
  await audit(me.id, "option_updated", { type: "event", id: d.eventId }, { optionId: d.id, price: d.pricePerPersonAed, fare: d.fareOverrideAed });
  revalidatePath(`/events/${d.eventId}`);
  return { ok: true, message: "Saved. Ranking updated." };
}

async function loadOption(formData: FormData) {
  const id = formData.get("id");
  const eventId = formData.get("eventId");
  if (!isUuid(id) || !isUuid(eventId)) return null;
  const db = await getDb();
  const [c] = await db.select().from(eventCandidates).where(and(eq(eventCandidates.id, id), eq(eventCandidates.eventId, eventId)));
  return c ?? null;
}

async function syncEventStage(eventId: string) {
  const db = await getDb();
  const [e] = await db.select({ status: events.status }).from(events).where(eq(events.id, eventId));
  if (!e || !["draft", "researching", "shortlisting"].includes(e.status)) return;
  const list = await db.select({ s: eventCandidates.shortlisted }).from(eventCandidates).where(eq(eventCandidates.eventId, eventId));
  const status = list.some((x) => x.s) ? "shortlisting" : "researching";
  if (status !== e.status) await db.update(events).set({ status, updatedAt: new Date() }).where(eq(events.id, eventId));
}

export async function toggleShortlist(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const c = await loadOption(formData);
  if (!c) return;
  const db = await getDb();
  const shortlisted = !c.shortlisted;
  await db
    .update(eventCandidates)
    .set({ shortlisted, supplierStatus: shortlisted ? "shortlisted" : c.supplierStatus === "shortlisted" ? "not_contacted" : c.supplierStatus, updatedAt: new Date() })
    .where(eq(eventCandidates.id, c.id));
  await audit(me.id, shortlisted ? "option_shortlisted" : "option_unshortlisted", { type: "event", id: c.eventId }, { optionId: c.id });
  await syncEventStage(c.eventId);
  revalidatePath(`/events/${c.eventId}`);
  revalidatePath("/");
}

export async function rejectOption(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const c = await loadOption(formData);
  if (!c) return { error: "Option not found." };
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "Give a short reason (it's saved to company memory)." };
  const db = await getDb();
  await db.update(eventCandidates).set({ supplierStatus: "rejected", shortlisted: false, excludedReason: reason, updatedAt: new Date() }).where(eq(eventCandidates.id, c.id));
  await db.insert(decisions).values({ eventId: c.eventId, venueId: c.venueId, decision: "rejected", reason, decidedById: me.id });
  const [v] = await db.select({ name: venues.name, type: venues.type }).from(venues).where(eq(venues.id, c.venueId));
  if (v && formData.get("similarToo") === "on") {
    await db.insert(researchSignals).values({ eventId: c.eventId, kind: "dislike", name: v.name, descriptor: v.type, venueId: c.venueId, reason, createdById: me.id });
  }
  await audit(me.id, "option_rejected", { type: "event", id: c.eventId }, { optionId: c.id, reason });
  await syncEventStage(c.eventId);
  revalidatePath(`/events/${c.eventId}`);
  return { ok: true };
}

export async function restoreOption(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const c = await loadOption(formData);
  if (!c) return;
  const db = await getDb();
  await db.update(eventCandidates).set({ supplierStatus: "not_contacted", excludedReason: null, updatedAt: new Date() }).where(eq(eventCandidates.id, c.id));
  await audit(me.id, "option_restored", { type: "event", id: c.eventId }, { optionId: c.id });
  revalidatePath(`/events/${c.eventId}`);
}

export async function removeOption(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const c = await loadOption(formData);
  if (!c) return;
  const db = await getDb();
  await db.delete(eventCandidates).where(eq(eventCandidates.id, c.id));
  await audit(me.id, "option_removed", { type: "event", id: c.eventId }, { venueId: c.venueId });
  await syncEventStage(c.eventId);
  revalidatePath(`/events/${c.eventId}`);
}

export async function cancelPlannedEvent(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const id = formData.get("id");
  if (!isUuid(id)) return;
  const db = await getDb();
  await db.update(events).set({ status: "cancelled", updatedAt: new Date() }).where(eq(events.id, id));
  await audit(me.id, "event_cancelled", { type: "event", id });
  revalidatePath("/", "layout");
}

// ---------- Priorities (per event) ----------

const prioritySchema = z.object({
  eventId: z.string().refine(isUuid),
  preset: z.enum(["company", "budget", "experience", "nearby", "custom"]),
  taxiRule: z.enum(["strict", "preference", "ignore"]),
  taxiRiders: optInt("People claiming taxis", 0, 5000),
  w_budget: optInt("Budget weight", 0, 100),
  w_location: optInt("Distance weight", 0, 100),
  w_preferences: optInt("Preferences weight", 0, 100),
  w_suitability: optInt("Suitability weight", 0, 100),
  w_ratings: optInt("Ratings weight", 0, 100),
  w_history: optInt("History weight", 0, 100),
});

export async function setPriorities(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const parsed = prioritySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  let weights = d.preset === "custom" ? null : PRIORITY_PRESETS[d.preset].weights;
  if (d.preset === "custom") {
    const w = { budget: d.w_budget ?? 0, location: d.w_location ?? 0, preferences: d.w_preferences ?? 0, suitability: d.w_suitability ?? 0, ratings: d.w_ratings ?? 0, history: d.w_history ?? 0 };
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    if (total !== 100) return { error: `Priorities must add up to 100% (currently ${total}%).` };
    weights = w;
  }
  const db = await getDb();
  const [e] = await db.select({ headcount: events.headcount }).from(events).where(eq(events.id, d.eventId));
  if (!e) return { error: "Event not found." };
  if (d.taxiRiders != null && e.headcount != null && d.taxiRiders > e.headcount) return { error: "People claiming taxis can't be more than the participants." };
  await db.update(events).set({ rankingWeights: weights, taxiRule: d.taxiRule, taxiRiders: d.taxiRiders, updatedAt: new Date() }).where(eq(events.id, d.eventId));
  await audit(me.id, "priorities_updated", { type: "event", id: d.eventId }, { preset: d.preset, taxiRule: d.taxiRule, taxiRiders: d.taxiRiders });
  revalidatePath(`/events/${d.eventId}`);
  return { ok: true, message: "Priorities saved. Ranking updated." };
}

// ---------- "More like this" / "Not for us" ----------

const signalSchema = z.object({
  eventId: z.string().refine(isUuid),
  kind: z.enum(["like", "dislike"]),
  name: z.string().trim().min(1).max(200),
  descriptor: z.string().trim().max(200).nullable().optional(),
  venueId: z.string().refine(isUuid).nullable().optional(),
  externalId: z.string().max(100).nullable().optional(),
  reason: z.string().trim().max(500).nullable().optional(),
});

export async function addSignal(input: unknown): Promise<{ error?: string; id?: string }> {
  const me = await requireUser([...EDITORS]);
  const parsed = signalSchema.safeParse(input);
  if (!parsed.success) return { error: "Couldn't save that." };
  const s = parsed.data;
  const db = await getDb();
  // One signal per suggestion: a new tap replaces the old one.
  const existing = await db.select().from(researchSignals).where(eq(researchSignals.eventId, s.eventId));
  const same = existing.find((x) => (s.externalId && x.externalId === s.externalId) || (s.venueId && x.venueId === s.venueId) || x.name === s.name);
  if (same) await db.delete(researchSignals).where(eq(researchSignals.id, same.id));
  const [row] = await db
    .insert(researchSignals)
    .values({ eventId: s.eventId, kind: s.kind, name: s.name, descriptor: s.descriptor ?? null, venueId: s.venueId ?? null, externalId: s.externalId ?? null, reason: s.reason ?? null, createdById: me.id })
    .returning({ id: researchSignals.id });
  await audit(me.id, s.kind === "like" ? "taste_liked" : "taste_disliked", { type: "event", id: s.eventId }, { name: s.name, descriptor: s.descriptor });
  revalidatePath(`/events/${s.eventId}`);
  return { id: row.id };
}

export async function removeSignal(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const id = formData.get("id");
  const eventId = formData.get("eventId");
  if (!isUuid(id) || !isUuid(eventId)) return;
  const db = await getDb();
  await db.delete(researchSignals).where(and(eq(researchSignals.id, id), eq(researchSignals.eventId, eventId)));
  await audit(me.id, "taste_removed", { type: "event", id: eventId });
  revalidatePath(`/events/${eventId}`);
}

/** "More like this" on an option in the comparison: remember it and open research. */
export async function moreLikeOption(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const c = await loadOption(formData);
  if (!c) return;
  const db = await getDb();
  const [v] = await db.select({ name: venues.name, type: venues.type }).from(venues).where(eq(venues.id, c.venueId));
  if (!v) return;
  await addSignal({ eventId: c.eventId, kind: "like", name: v.name, descriptor: v.type, venueId: c.venueId });
  await audit(me.id, "more_like_requested", { type: "event", id: c.eventId }, { name: v.name });
  redirect(`/events/${c.eventId}?tab=research&more=1`);
}

export async function saveTasteNotes(eventId: string, notes: string) {
  const me = await requireUser([...EDITORS]);
  if (!isUuid(eventId)) return;
  const db = await getDb();
  await db.update(events).set({ tasteNotes: notes.trim().slice(0, 2000) || null, updatedAt: new Date() }).where(eq(events.id, eventId));
  await audit(me.id, "taste_notes_updated", { type: "event", id: eventId });
}
