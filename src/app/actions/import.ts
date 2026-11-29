"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { getDb } from "@/lib/db/client";
import { decisions, events, expenses, feedback, venues } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { venueDedupeKey } from "@/lib/venues";
import { MAX_IMPORT_ROWS, headerToKey, validateRows, type RawRow, type RowResult } from "@/lib/import";

export type PreviewResult = { error?: string; rows?: { row: number; raw: RawRow }[]; results?: RowResult[]; ignoredColumns?: string[] };

const MAX_BYTES = 5 * 1024 * 1024;

function cellToPrimitive(v: ExcelJS.CellValue): string | number | null {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10); // Excel dates are stored as UTC midnight
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") {
    if ("result" in v) return cellToPrimitive((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("");
    if ("text" in v) return String((v as ExcelJS.CellHyperlinkValue).text);
  }
  return String(v);
}

/** Minimal CSV reader (handles quoted values with commas and line breaks). */
function parseCsv(textIn: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  const t = textIn.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cur); out.push(row); row = []; cur = "";
    } else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); out.push(row); }
  return out;
}

async function readTable(file: File): Promise<(string | number | null)[][]> {
  const buf = Buffer.from(await file.arrayBuffer());
  if (/\.csv$/i.test(file.name)) return parseCsv(buf.toString("utf8"));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  // Use the "Past events" sheet if present, otherwise the first sheet.
  const ws = wb.getWorksheet("Past events") ?? wb.worksheets[0];
  if (!ws) return [];
  const table: (string | number | null)[][] = [];
  ws.eachRow({ includeEmpty: true }, (r, n) => {
    const vals: (string | number | null)[] = [];
    for (let c = 1; c <= ws.columnCount; c++) vals.push(cellToPrimitive(r.getCell(c).value));
    table[n - 1] = vals;
  });
  return Array.from(table, (r) => r ?? []);
}

async function existingKeys() {
  const db = await getDb();
  const vs = await db.select({ id: venues.id, key: venues.dedupeKey }).from(venues);
  const evs = await db.select({ q: events.quarter, y: events.year, venueId: events.finalVenueId }).from(events);
  const keyById = new Map(vs.map((v) => [v.id, v.key]));
  return {
    venueKeys: new Set(vs.map((v) => v.key)),
    eventKeys: new Set(evs.filter((e) => e.venueId && e.q && e.y).map((e) => `${e.q}|${e.y}|${keyById.get(e.venueId!)}`)),
    venueIdByKey: new Map(vs.map((v) => [v.key, v.id])),
  };
}

/** Step 1: read the file and show what would be imported. Nothing is saved. */
export async function previewImport(formData: FormData): Promise<PreviewResult> {
  await requireUser(["admin", "organizer"]);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file first." };
  if (!/\.(xlsx|csv)$/i.test(file.name)) return { error: "Use the Excel template (.xlsx) or a .csv file." };
  if (file.size > MAX_BYTES) return { error: "The file is larger than 5 MB." };

  let table: (string | number | null)[][];
  try {
    table = await readTable(file);
  } catch {
    return { error: "The file couldn't be read. Save it as .xlsx from Excel and try again." };
  }
  const headerIdx = table.findIndex((r) => r.some((c) => typeof c === "string" && headerToKey(c) === "quarter"));
  if (headerIdx < 0) return { error: "No “Quarter” column found. Please use the template's column headings." };
  const headers = table[headerIdx].map((h) => (h == null ? "" : String(h)));
  const keys = headers.map((h) => (h ? headerToKey(h) : undefined));
  const ignoredColumns = headers.filter((h, i) => h && !keys[i]);
  if (!keys.includes("year")) return { error: "No “Year” column found. Please use the template's column headings." };

  const rows = table
    .slice(headerIdx + 1)
    .map((cells, i) => {
      const raw: RawRow = {};
      keys.forEach((k, ci) => {
        if (k) raw[k] = cells[ci] ?? null;
      });
      return { row: headerIdx + 2 + i, raw };
    })
    .filter(({ raw }) => Object.values(raw).some((v) => v != null && String(v).trim() !== ""));
  if (rows.length === 0) return { error: "The file has no event rows under the headings." };
  if (rows.length > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS} rows at a time.` };

  const results = validateRows(rows, await existingKeys());
  return { rows, results, ignoredColumns };
}

/** Step 2: save the valid rows. Re-checks everything on the server first. */
export async function commitImport(rows: { row: number; raw: RawRow }[]): Promise<{ error?: string; imported?: number; skipped?: number }> {
  const me = await requireUser(["admin", "organizer"]);
  if (!Array.isArray(rows) || rows.length === 0) return { error: "Nothing to import." };
  if (rows.length > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS} rows at a time.` };
  const ex = await existingKeys();
  const results = validateRows(rows, ex);
  const good = results.filter((r) => r.status === "ok" && r.data);
  if (good.length === 0) return { error: "No rows are ready to import. Fix the errors and upload again." };

  const db = await getDb();
  const venueIdByKey = new Map(ex.venueIdByKey);
  await db.transaction(async (tx) => {
    for (const { data: d } of good) {
      if (!d) continue;
      let venueId: string | null = null;
      if (d.venueName && d.venueKey) {
        venueId = venueIdByKey.get(d.venueKey) ?? null;
        if (!venueId) {
          const [v] = await tx
            .insert(venues)
            .values({ name: d.venueName, area: d.venueArea, dedupeKey: venueDedupeKey(d.venueName, d.venueArea), notes: "Added from a past-events import." })
            .returning({ id: venues.id });
          venueId = v.id;
          venueIdByKey.set(d.venueKey, venueId);
        }
        if (d.exclude) await tx.update(venues).set({ excludeFromRecommendations: true, updatedAt: new Date() }).where(eq(venues.id, venueId));
      }
      const [ev] = await tx
        .insert(events)
        .values({
          name: d.name,
          quarter: d.quarter,
          year: d.year,
          status: "completed",
          eventDate: d.eventDate,
          headcount: d.participants,
          activityDescription: d.activity,
          activityCategories: d.categories,
          finalVenueId: venueId,
          createdById: me.id,
          notes: "Imported from spreadsheet.",
        })
        .returning({ id: events.id });
      if (d.totalCostAed != null) {
        await tx.insert(expenses).values({ eventId: ev.id, category: "other", description: "Total cost (imported)", actualAed: d.totalCostAed });
      }
      if (d.rating != null || d.feedback) {
        await tx.insert(feedback).values({
          eventId: ev.id,
          venueId,
          rating: d.rating,
          respondent: "Team summary (imported)",
          comments: [d.ratingNote, d.feedback].filter(Boolean).join(" ") || null,
        });
      }
      if (d.whyChosen) {
        await tx.insert(decisions).values({ eventId: ev.id, venueId, decision: "selected", reason: d.whyChosen, decidedById: me.id });
      }
    }
  });
  await audit(me.id, "events_imported", { type: "event" }, { imported: good.length, skipped: results.length - good.length });
  revalidatePath("/events", "layout");
  revalidatePath("/venues", "layout");
  revalidatePath("/");
  return { imported: good.length, skipped: results.length - good.length };
}
