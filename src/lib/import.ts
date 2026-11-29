/**
 * Past-events import: turns spreadsheet rows into validated records.
 * Pure functions (no database), so they can be tested and re-run on the
 * server before anything is saved.
 */
import { ACTIVITY_CATEGORIES } from "./defaults";
import { venueDedupeKey } from "./venues";

export const IMPORT_COLUMNS = [
  { key: "quarter", header: "Quarter", required: true, help: "Q1, Q2, Q3 or Q4" },
  { key: "year", header: "Year", required: true, help: "e.g. 2026" },
  { key: "name", header: "Event name", help: "Optional. Defaults to “Q3 2026 Team Activity”" },
  { key: "date", header: "Date", help: "Optional. The day of the event" },
  { key: "venue", header: "Venue", help: "Venue or restaurant name" },
  { key: "area", header: "Area", help: "e.g. Palm Jumeirah. Helps recognise the same venue" },
  { key: "activity", header: "Activity", help: "What the team did" },
  { key: "categories", header: "Categories", help: `Optional, comma-separated: ${ACTIVITY_CATEGORIES.join(", ")}` },
  { key: "participants", header: "Participants", help: "Number of people who attended" },
  { key: "totalCost", header: "Total cost (AED)", help: "Actual amount spent, all-in" },
  { key: "costPerPerson", header: "Cost per person (AED)", help: "Used if total cost is empty (× participants)" },
  { key: "rating", header: "Team rating (1-5)", help: "Average team rating" },
  { key: "feedback", header: "Team feedback", help: "What the team said" },
  { key: "whyChosen", header: "Why chosen", help: "Reason this venue/activity was picked" },
  { key: "exclude", header: "Exclude venue (Yes/No)", help: "Yes = don't recommend this venue again. Default Yes" },
] as const;

export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];
export type RawRow = Partial<Record<ImportKey, string | number | null>>;
export const MAX_IMPORT_ROWS = 500;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER_TO_KEY = new Map<string, ImportKey>();
for (const c of IMPORT_COLUMNS) HEADER_TO_KEY.set(norm(c.header), c.key);
// A few forgiving aliases.
for (const [alias, key] of [
  ["q", "quarter"],
  ["eventdate", "date"],
  ["restaurant", "venue"],
  ["location", "area"],
  ["headcount", "participants"],
  ["attendees", "participants"],
  ["totalcost", "totalCost"],
  ["total", "totalCost"],
  ["costperperson", "costPerPerson"],
  ["priceperhead", "costPerPerson"],
  ["rating", "rating"],
  ["feedback", "feedback"],
  ["reason", "whyChosen"],
  ["exclude", "exclude"],
] as const)
  HEADER_TO_KEY.set(alias, key);

export function headerToKey(header: string): ImportKey | undefined {
  return HEADER_TO_KEY.get(norm(header));
}

export type ParsedEvent = {
  quarter: "Q1" | "Q2" | "Q3" | "Q4";
  year: number;
  name: string;
  eventDate: string | null;
  venueName: string | null;
  venueArea: string | null;
  venueKey: string | null;
  activity: string | null;
  categories: string[];
  participants: number | null;
  totalCostAed: number | null;
  rating: number | null;
  ratingNote: string | null;
  feedback: string | null;
  whyChosen: string | null;
  exclude: boolean;
};

export type RowResult = {
  row: number; // spreadsheet row number, for the user
  status: "ok" | "error" | "duplicate";
  errors: string[];
  warnings: string[];
  venueMatch: "existing" | "new" | "none";
  data?: ParsedEvent;
};

const text = (v: unknown) => {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};

function num(v: unknown): number | null | "bad" {
  const s = text(v);
  if (s == null) return null;
  const n = Number(s.replace(/[,\s]|aed|usd/gi, ""));
  return Number.isFinite(n) ? n : "bad";
}

const pad = (n: number) => String(n).padStart(2, "0");
function validDate(y: number, m: number, d: number) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Accepts 2026-08-14, 14/08/2026 (day first, as used in the UAE) or an ISO timestamp. */
export function parseDate(v: unknown): string | null | "bad" {
  const s = text(v);
  if (s == null) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : "bad";
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : "bad";
  }
  return "bad";
}

export function validateRows(
  rows: { row: number; raw: RawRow }[],
  existing: { venueKeys: Set<string>; eventKeys: Set<string> } // eventKeys: `${quarter}|${year}|${venueKey}`
): RowResult[] {
  const seenInFile = new Set<string>();
  const results: RowResult[] = [];

  for (const { row, raw } of rows) {
    if (Object.values(raw).every((v) => text(v) == null)) continue; // blank line
    const errors: string[] = [];
    const warnings: string[] = [];

    const qRaw = text(raw.quarter)?.toUpperCase().replace(/\s/g, "") ?? "";
    const quarter = (/^Q?[1-4]$/.test(qRaw) ? `Q${qRaw.replace("Q", "")}` : null) as ParsedEvent["quarter"] | null;
    if (!quarter) errors.push("Quarter must be Q1, Q2, Q3 or Q4.");

    const yearN = num(raw.year);
    const year = typeof yearN === "number" && Number.isInteger(yearN) && yearN >= 2000 && yearN <= 2100 ? yearN : null;
    if (year == null) errors.push("Year must be a 4-digit year.");

    const eventDate = parseDate(raw.date);
    if (eventDate === "bad") errors.push("Date must look like 2026-08-14 or 14/08/2026.");
    else if (eventDate && year && Number(eventDate.slice(0, 4)) !== year) errors.push(`Date is in ${eventDate.slice(0, 4)} but Year says ${year}.`);

    const participantsN = num(raw.participants);
    let participants: number | null = null;
    if (participantsN === "bad" || (typeof participantsN === "number" && (participantsN < 1 || !Number.isInteger(participantsN)))) errors.push("Participants must be a whole number.");
    else participants = participantsN;

    const total = num(raw.totalCost);
    const pp = num(raw.costPerPerson);
    if (total === "bad" || (typeof total === "number" && total < 0)) errors.push("Total cost must be a number.");
    if (pp === "bad" || (typeof pp === "number" && pp < 0)) errors.push("Cost per person must be a number.");
    let totalCostAed: number | null = typeof total === "number" ? Math.round(total * 100) / 100 : null;
    if (totalCostAed == null && typeof pp === "number") {
      if (participants) totalCostAed = Math.round(pp * participants * 100) / 100;
      else warnings.push("Cost per person was given without participants, so no total could be calculated.");
    } else if (totalCostAed != null && typeof pp === "number" && participants) {
      const implied = pp * participants;
      if (Math.abs(implied - totalCostAed) > Math.max(1, totalCostAed * 0.02)) {
        warnings.push(`Total cost (${totalCostAed}) doesn't match cost per person × participants (${implied}). The total is used.`);
      }
    }

    const ratingN = num(raw.rating);
    let rating: number | null = null;
    let ratingNote: string | null = null;
    if (ratingN === "bad" || (typeof ratingN === "number" && (ratingN < 1 || ratingN > 5))) errors.push("Team rating must be between 1 and 5.");
    else if (typeof ratingN === "number") {
      rating = Math.round(ratingN);
      if (rating !== ratingN) ratingNote = `Imported team average: ${ratingN}.`;
    }

    const categories: string[] = [];
    for (const c of (text(raw.categories) ?? "").split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
      const match = ACTIVITY_CATEGORIES.find((k) => k.toLowerCase() === c.toLowerCase());
      if (match) categories.push(match);
      else warnings.push(`Category "${c}" isn't one of the app's categories and was skipped.`);
    }

    const venueName = text(raw.venue);
    const venueArea = text(raw.area);
    const venueKey = venueName ? venueDedupeKey(venueName, venueArea) : null;
    const venueMatch: RowResult["venueMatch"] = !venueKey ? "none" : existing.venueKeys.has(venueKey) ? "existing" : "new";

    const exRaw = text(raw.exclude)?.toLowerCase();
    let exclude = true;
    if (exRaw != null) {
      if (["yes", "y", "true", "1"].includes(exRaw)) exclude = true;
      else if (["no", "n", "false", "0"].includes(exRaw)) exclude = false;
      else errors.push("Exclude venue must be Yes or No.");
    }

    for (const [k, max] of [["name", 200], ["activity", 500], ["feedback", 2000], ["whyChosen", 2000], ["venue", 200], ["area", 100]] as const) {
      if ((text(raw[k])?.length ?? 0) > max) errors.push(`${IMPORT_COLUMNS.find((c) => c.key === k)!.header} is too long (max ${max} characters).`);
    }

    let status: RowResult["status"] = errors.length ? "error" : "ok";
    if (status === "ok" && quarter && year && venueKey) {
      const key = `${quarter}|${year}|${venueKey}`;
      if (existing.eventKeys.has(key)) {
        status = "duplicate";
        warnings.push("Already recorded in the app — will be skipped.");
      } else if (seenInFile.has(key)) {
        status = "duplicate";
        warnings.push("Same quarter and venue appears earlier in this file — will be skipped.");
      }
      seenInFile.add(key);
    }
    if (status === "ok" && !venueName) warnings.push("No venue given; the event is recorded without one.");

    results.push({
      row,
      status,
      errors,
      warnings,
      venueMatch,
      data:
        quarter && year && !errors.length
          ? {
              quarter,
              year,
              name: text(raw.name) ?? `${quarter} ${year} Team Activity`,
              eventDate: eventDate === "bad" ? null : eventDate,
              venueName,
              venueArea,
              venueKey,
              activity: text(raw.activity),
              categories,
              participants,
              totalCostAed,
              rating,
              ratingNote,
              feedback: text(raw.feedback),
              whyChosen: text(raw.whyChosen),
              exclude,
            }
          : undefined,
    });
  }
  return results;
}
