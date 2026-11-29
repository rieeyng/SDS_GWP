/**
 * "Research with Claude": the app writes a precise brief; the organizer runs it
 * in claude.ai (which searches the web) and pastes the structured answer back.
 * The answer is checked here before anything is saved: no source link, no entry.
 */
import { z } from "zod";
import { formatAed } from "./calc/money";
import { maxRoadKmForFare } from "./calc/fare";

export type BriefInput = {
  eventName: string;
  preferredDate: string | null;
  alternativeDates: string[];
  durationHours: number | null;
  headcount: number;
  officeAddress: string;
  officeLat: number | null;
  officeLng: number | null;
  radiusKm: number;
  preferredArea: string | null;
  taxiLimitAed: number;
  taxiStartFareAed: number;
  taxiPerKmAed: number;
  taxiMinFareAed: number;
  budgetPerPersonAed: number;
  venueBudgetPerPersonAed: number; // after reserving taxis
  categories: string[];
  mandatoryCategories: string[];
  instructions: string | null;
  excludedVenues: string[];
  alreadyConsidered: string[];
  // Tailoring (all optional)
  taxiRule?: "strict" | "preference" | "ignore";
  taxiRiders?: number;
  budgetFirst?: boolean;
  tasteNotes?: string | null;
  liked?: { name: string; descriptor: string | null }[];
  disliked?: { name: string; descriptor: string | null; reason: string | null }[];
  /** Narrow one research request: one activity type, or "more like" the liked examples. */
  focus?: { kind: "category"; category: string } | { kind: "similar" } | null;
  count?: string; // e.g. "3–5"
  skip?: string[]; // names already shown in this round
};

export function buildResearchBrief(b: BriefInput) {
  const rule = b.taxiRule ?? "strict";
  const riders = b.taxiRiders ?? b.headcount;
  const liked = b.liked ?? [];
  const disliked = b.disliked ?? [];
  const skip = [...new Set([...(b.alreadyConsidered ?? []), ...(b.skip ?? [])])];
  const reachKm = maxRoadKmForFare(b.taxiLimitAed, {
    taxiStartFareAed: b.taxiStartFareAed,
    taxiPerKmAed: b.taxiPerKmAed,
    taxiWaitPerMinAed: 0,
    taxiSalikPerGateAed: 0,
    taxiMinFareAed: b.taxiMinFareAed,
    taxiLimitOneWayAed: b.taxiLimitAed,
    roadDistanceFactor: 1,
  });
  const lines = [
    `Please research real venues and activities in Dubai for a company team event, using web search. Accuracy matters more than quantity.`,
    ``,
    `EVENT`,
    `- ${b.eventName}, ${b.headcount} people${b.durationHours ? `, about ${b.durationHours} hours` : ""}`,
    `- Preferred date: ${b.preferredDate ?? "not fixed yet"}${b.alternativeDates.length ? `; alternatives: ${b.alternativeDates.join(", ")}` : ""}`,
    b.focus?.kind === "category"
      ? `- THIS SEARCH: focus only on "${b.focus.category}" options.`
      : `- Activity types wanted: ${b.categories.length ? b.categories.join(", ") : "open to ideas"}${b.mandatoryCategories.length ? ` (must include: ${b.mandatoryCategories.join(", ")})` : ""}`,
    b.tasteNotes ? `- What we're looking for, in our words: ${b.tasteNotes}` : null,
    b.instructions ? `- Other wishes: ${b.instructions}` : null,
    liked.length
      ? `- We LIKED these suggestions${b.focus?.kind === "similar" ? " — THIS SEARCH: find different places that are similar to them (same kind of experience, price level and feel)" : " — prefer similar ones"}: ${liked.map((l) => `${l.name}${l.descriptor ? ` (${l.descriptor})` : ""}`).join("; ")}`
      : null,
    disliked.length
      ? `- NOT FOR US — avoid these and anything similar: ${disliked.map((d) => `${d.name}${d.descriptor ? ` (${d.descriptor})` : ""}${d.reason ? ` — ${d.reason}` : ""}`).join("; ")}`
      : null,
    ``,
    `LOCATION`,
    `- Starting point: ${b.officeAddress}${b.officeLat != null ? ` (${b.officeLat.toFixed(5)}, ${b.officeLng!.toFixed(5)})` : ""}`,
    rule === "ignore"
      ? `- Distance is flexible: anywhere reasonable in Dubai is fine${b.preferredArea ? ` (${b.preferredArea} preferred)` : ""}.`
      : rule === "preference"
        ? `- Preferably within about ${b.radiusKm} km${b.preferredArea ? `, around ${b.preferredArea}` : ""} — closer is a plus, but a great option a bit further away is still welcome.`
        : `- Within about ${b.radiusKm} km${b.preferredArea ? `, preferably around ${b.preferredArea}` : ""}.`,
    rule !== "ignore" && riders > 0
      ? `- ${riders === b.headcount ? "Taxi fares" : `Taxi fares for ${riders} of the ${b.headcount} people`} are reimbursed up to ${formatAed(b.taxiLimitAed, { decimals: 0 })} one way per taxi (Dubai Taxi: AED ${b.taxiStartFareAed} start + AED ${b.taxiPerKmAed}/km, minimum AED ${b.taxiMinFareAed}), so roughly ${reachKm.toFixed(0)} km of road${rule === "strict" ? " at most" : " is ideal"}.`
      : null,
    ``,
    `BUDGET${b.budgetFirst ? " (our most important criterion)" : ""}`,
    `- ${formatAed(b.budgetPerPersonAed)} per person in total, of which about ${formatAed(b.venueBudgetPerPersonAed)} per person is available for the venue/activity, food and drinks (taxis are already reserved).`,
    `- Many Dubai prices are quoted "++" (before service charge, municipality fee and VAT). Say whether each price is net or ++.`,
    ``,
    `DO NOT SUGGEST (the team has been there): ${b.excludedVenues.length ? b.excludedVenues.join("; ") : "none"}`,
    skip.length ? `ALREADY SEEN (don't repeat — suggest different places): ${skip.join("; ")}` : null,
    ``,
    `STRICT RULES`,
    `1. Only real, currently operating places you found in sources. Never invent a venue, price, email, phone number, capacity or availability.`,
    `2. Every venue needs at least one source URL. Every price needs the URL of the page where you saw it.`,
    `3. If you can't find something, use null. If you give an estimate instead of a published price, set "priceIsEstimate": true.`,
    `4. Aim for ${b.count ?? "6–12"} options that best fit the requirements.`,
    ``,
    `Reply with ONLY this JSON (no other text):`,
    "```json",
    JSON.stringify(
      {
        venues: [
          {
            name: "string",
            area: "string or null",
            address: "string or null",
            lat: "number or null",
            lng: "number or null",
            type: "string, e.g. Escape room, Restaurant",
            categories: ["one or more of: " + (b.categories.length ? b.categories : ["Team building", "Restaurants & dining"]).join(", ")],
            website: "url or null",
            bookingUrl: "url or null",
            phone: "string or null",
            email: "string or null",
            capacityMin: "number or null",
            capacityMax: "number or null",
            pricePerPersonAed: "number or null",
            priceBasis: "net | plus_plus | unknown",
            priceIsEstimate: "true | false",
            priceSourceUrl: "url or null",
            packageDetails: "what the price includes, or null",
            publicRating: "number 0-5 or null",
            publicReviewCount: "number or null",
            sourceUrls: ["url", "..."],
            whyItFits: "one sentence",
          },
        ],
      },
      null,
      2
    ),
    "```",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

// ---------- Reading the answer back ----------

const nullish = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === "" || v === "null" || v === undefined ? null : v), s.nullable());
const url = nullish(z.string().trim().url().refine((u) => /^https?:\/\//i.test(u), "must start with http"));
const numOrNull = (min: number, max: number) =>
  nullish(z.preprocess((v) => (typeof v === "string" ? Number(v.replace(/[,\s]|aed/gi, "")) : v), z.number().min(min).max(max)));

const venueSchema = z.object({
  name: z.string().trim().min(2).max(200),
  area: nullish(z.string().trim().max(100)),
  address: nullish(z.string().trim().max(500)),
  lat: numOrNull(22, 27), // inside the UAE
  lng: numOrNull(51, 57),
  type: nullish(z.string().trim().max(100)),
  categories: z.array(z.string()).optional().default([]),
  website: url.catch(null),
  bookingUrl: url.catch(null),
  phone: nullish(z.string().trim().max(50)).catch(null),
  email: nullish(z.email()).catch(null),
  capacityMin: numOrNull(0, 100000).catch(null),
  capacityMax: numOrNull(0, 100000).catch(null),
  pricePerPersonAed: numOrNull(0, 100000).catch(null),
  priceBasis: nullish(z.enum(["net", "plus_plus", "unknown"])).catch(null),
  priceIsEstimate: z.preprocess((v) => v === true || v === "true", z.boolean()).optional().default(false),
  priceSourceUrl: url.catch(null),
  packageDetails: nullish(z.string().trim().max(1000)).catch(null),
  publicRating: numOrNull(0, 5).catch(null),
  publicReviewCount: numOrNull(0, 10_000_000).catch(null),
  sourceUrls: z.array(z.string()).optional().default([]),
  whyItFits: nullish(z.string().trim().max(500)).catch(null),
});

export type ResearchVenue = z.infer<typeof venueSchema> & { sourceUrls: string[] };
export type ResearchRow = { index: number; status: "ok" | "error"; errors: string[]; warnings: string[]; venue?: ResearchVenue; rawName: string };

/** Finds the JSON in whatever was pasted (code fences, extra text…). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.search(/[[{]/);
  const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
  if (start < 0 || end < start) throw new Error("No JSON found in the pasted text.");
  return JSON.parse(body.slice(start, end + 1));
}

export function validateResearch(pasted: string, allowedCategories: readonly string[]): { error?: string; rows: ResearchRow[] } {
  let data: unknown;
  try {
    data = extractJson(pasted);
  } catch (e) {
    return { error: `Couldn't read the answer: ${(e as Error).message} Paste Claude's whole reply.`, rows: [] };
  }
  const list = Array.isArray(data) ? data : (data as { venues?: unknown })?.venues;
  if (!Array.isArray(list) || list.length === 0) return { error: "The answer has no venues in it.", rows: [] };
  if (list.length > 50) return { error: "Too many venues at once (max 50).", rows: [] };

  return {
    rows: list.map((item, index): ResearchRow => {
      const rawName = String((item as { name?: unknown })?.name ?? `Entry ${index + 1}`);
      const parsed = venueSchema.safeParse(item);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { index, status: "error", rawName, warnings: [], errors: [`${issue.path.join(".") || "entry"}: ${issue.message}`] };
      }
      const v = parsed.data;
      const errors: string[] = [];
      const warnings: string[] = [];
      const sources = [...new Set([...v.sourceUrls, v.website, v.priceSourceUrl, v.bookingUrl].filter((u): u is string => !!u && /^https?:\/\//i.test(u)))];
      if (sources.length === 0) errors.push("No source link — entries without a source are not accepted.");
      if (v.pricePerPersonAed != null && !v.priceSourceUrl && !v.priceIsEstimate) {
        v.priceIsEstimate = true;
        warnings.push("Price has no source page, so it is treated as an estimate.");
      }
      if (v.capacityMin != null && v.capacityMax != null && v.capacityMin > v.capacityMax) {
        v.capacityMin = null;
        warnings.push("Capacity range was contradictory and was dropped.");
      }
      const cats = v.categories.map((c) => allowedCategories.find((a) => a.toLowerCase() === c.toLowerCase())).filter((c): c is string => !!c);
      if (v.lat == null || v.lng == null) warnings.push("No map location — taxi fare can't be estimated until you add one.");
      return {
        index,
        status: errors.length ? "error" : "ok",
        rawName,
        errors,
        warnings,
        venue: { ...v, categories: [...new Set(cats)], sourceUrls: sources },
      };
    }),
  };
}
