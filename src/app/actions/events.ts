"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { decisions, events, expenses, feedback, venues } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { venueDedupeKey } from "@/lib/venues";
import { ACTIVITY_CATEGORIES } from "@/lib/defaults";
import { QUARTERS, firstError, isUuid, optDate, optInt, optNum, optText, reqText } from "@/lib/validation";
import type { FormState } from "./types";

const EDITORS = ["admin", "organizer"] as const;

const eventSchema = z.object({
  quarter: z.enum(QUARTERS, { error: "Choose a quarter." }),
  year: z.coerce.number({ error: "Enter the year." }).int().min(2000, "Year looks wrong.").max(2100, "Year looks wrong."),
  name: optText(200),
  eventDate: optDate("Date"),
  headcount: optInt("Participants", 1, 5000),
  status: z.enum(["completed", "cancelled", "archived", "draft"]).default("completed"),
  activityDescription: optText(500),
  budgetPerPersonUsd: optNum("Budget per person", 0, 100000),
  notes: optText(4000),
  venueChoice: z.string().default(""),
  newVenueName: optText(200),
  newVenueArea: optText(100),
});

/** Resolves the venue: an existing one, a brand-new one, or none. Never creates duplicates. */
async function resolveVenue(choice: string, name: string | null, area: string | null) {
  const db = await getDb();
  if (isUuid(choice)) {
    const [v] = await db.select({ id: venues.id }).from(venues).where(eq(venues.id, choice));
    if (!v) throw new Error("That venue no longer exists.");
    return { id: v.id, created: false };
  }
  if (choice === "new") {
    if (!name) throw new Error("Enter the new venue's name.");
    const key = venueDedupeKey(name, area);
    const [existing] = await db.select({ id: venues.id }).from(venues).where(eq(venues.dedupeKey, key));
    if (existing) return { id: existing.id, created: false };
    const [v] = await db.insert(venues).values({ name, area, dedupeKey: key }).returning({ id: venues.id });
    return { id: v.id, created: true };
  }
  return null;
}

export async function saveEvent(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const id = formData.get("id");
  const parsed = eventSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  if (d.eventDate && Number(d.eventDate.slice(0, 4)) !== d.year) {
    return { error: `The date is in ${d.eventDate.slice(0, 4)} but the year says ${d.year}.` };
  }
  const categories = formData
    .getAll("activityCategories")
    .map(String)
    .filter((c) => (ACTIVITY_CATEGORIES as readonly string[]).includes(c));

  let venue: { id: string; created: boolean } | null;
  try {
    venue = await resolveVenue(d.venueChoice, d.newVenueName, d.newVenueArea);
  } catch (e) {
    return { error: (e as Error).message };
  }

  const db = await getDb();
  const values = {
    name: d.name ?? `${d.quarter} ${d.year} Team Activity`,
    quarter: d.quarter,
    year: d.year,
    eventDate: d.eventDate,
    headcount: d.headcount,
    status: d.status,
    activityDescription: d.activityDescription,
    activityCategories: categories,
    budgetPerPersonUsd: d.budgetPerPersonUsd,
    notes: d.notes,
    finalVenueId: venue?.id ?? null,
    updatedAt: new Date(),
  };

  // Company memory: a venue the team has used is excluded from future recommendations by default.
  // New event: the box can only turn exclusion ON. Editing: the box mirrors and controls the setting.
  const wantExclude = formData.get("excludeVenue") === "on";
  if (venue && d.status === "completed" && (wantExclude || isUuid(id))) {
    await db.update(venues).set({ excludeFromRecommendations: wantExclude, updatedAt: new Date() }).where(eq(venues.id, venue.id));
  }

  if (isUuid(id)) {
    await db.update(events).set(values).where(eq(events.id, id));
    await audit(me.id, "event_updated", { type: "event", id }, { name: values.name });
    revalidatePath("/events", "layout");
    revalidatePath("/venues", "layout");
    return { ok: true, message: "Event saved." };
  }

  // Same venue already recorded for that quarter? Probably a duplicate.
  if (venue) {
    const [dup] = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.finalVenueId, venue.id), eq(events.quarter, d.quarter), eq(events.year, d.year)));
    if (dup) return { error: `An event at this venue is already recorded for ${d.quarter} ${d.year}.`, message: dup.id };
  }
  const [created] = await db.insert(events).values({ ...values, createdById: me.id }).returning({ id: events.id });
  await audit(me.id, "event_created", { type: "event", id: created.id }, { name: values.name, newVenue: venue?.created ?? false });
  revalidatePath("/events", "layout");
  revalidatePath("/venues", "layout");
  redirect(`/events/${created.id}?created=1`);
}

// ---------- Costs ----------

const expenseSchema = z
  .object({
    eventId: z.string().refine(isUuid),
    category: z.enum(["venue", "food", "transport", "activity", "other"], { error: "Choose a category." }),
    description: optText(300),
    estimatedAed: optNum("Estimated amount", 0, 10_000_000),
    actualAed: optNum("Actual amount", 0, 10_000_000),
  })
  .refine((v) => v.estimatedAed != null || v.actualAed != null, { message: "Enter an estimated or actual amount." });

export async function addExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const db = await getDb();
  const [row] = await db.insert(expenses).values(parsed.data).returning({ id: expenses.id });
  await audit(me.id, "expense_added", { type: "event", id: parsed.data.eventId }, { expenseId: row.id, ...parsed.data });
  revalidatePath(`/events/${parsed.data.eventId}`);
  revalidatePath("/events");
  return { ok: true, message: "Cost added." };
}

export async function deleteExpense(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const id = formData.get("id");
  const eventId = formData.get("eventId");
  if (!isUuid(id) || !isUuid(eventId)) return;
  const db = await getDb();
  const [old] = await db.delete(expenses).where(and(eq(expenses.id, id), eq(expenses.eventId, eventId))).returning();
  if (old) await audit(me.id, "expense_removed", { type: "event", id: eventId }, { removed: old });
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/events");
}

// ---------- Feedback ----------

const feedbackSchema = z
  .object({
    eventId: z.string().refine(isUuid),
    rating: optInt("Rating", 1, 5),
    respondent: optText(100),
    comments: optText(2000),
    wouldReturn: z.enum(["", "yes", "no"]).default(""),
  })
  .refine((v) => v.rating != null || v.comments != null, { message: "Add a rating or a comment." });

export async function addFeedback(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const parsed = feedbackSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const f = parsed.data;
  const db = await getDb();
  const [ev] = await db.select({ venueId: events.finalVenueId }).from(events).where(eq(events.id, f.eventId));
  if (!ev) return { error: "Event not found." };
  await db.insert(feedback).values({
    eventId: f.eventId,
    venueId: ev.venueId,
    rating: f.rating,
    respondent: f.respondent,
    comments: f.comments,
    wouldReturn: f.wouldReturn === "" ? null : f.wouldReturn === "yes",
  });
  await audit(me.id, "feedback_added", { type: "event", id: f.eventId }, { rating: f.rating });
  revalidatePath(`/events/${f.eventId}`);
  revalidatePath("/events");
  revalidatePath("/venues", "layout");
  return { ok: true, message: "Feedback added." };
}

export async function deleteFeedback(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const id = formData.get("id");
  const eventId = formData.get("eventId");
  if (!isUuid(id) || !isUuid(eventId)) return;
  const db = await getDb();
  const [old] = await db.delete(feedback).where(and(eq(feedback.id, id), eq(feedback.eventId, eventId))).returning();
  if (old) await audit(me.id, "feedback_removed", { type: "event", id: eventId }, { removed: old });
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/venues", "layout");
}

// ---------- Decisions (why chosen / rejected) ----------

const decisionSchema = z.object({
  eventId: z.string().refine(isUuid),
  venueChoice: z.string().default(""),
  decision: z.enum(["selected", "rejected", "shortlisted", "note"]),
  reason: reqText("Reason", 2000),
});

export async function addDecision(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser([...EDITORS]);
  const parsed = decisionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const db = await getDb();
  await db.insert(decisions).values({
    eventId: d.eventId,
    venueId: isUuid(d.venueChoice) ? d.venueChoice : null,
    decision: d.decision,
    reason: d.reason,
    decidedById: me.id,
  });
  await audit(me.id, "decision_recorded", { type: "event", id: d.eventId }, { decision: d.decision });
  revalidatePath(`/events/${d.eventId}`);
  revalidatePath("/venues", "layout");
  return { ok: true, message: "Decision recorded." };
}

export async function deleteDecision(formData: FormData) {
  const me = await requireUser([...EDITORS]);
  const id = formData.get("id");
  const eventId = formData.get("eventId");
  if (!isUuid(id) || !isUuid(eventId)) return;
  const db = await getDb();
  const [old] = await db.delete(decisions).where(and(eq(decisions.id, id), eq(decisions.eventId, eventId))).returning();
  if (old) await audit(me.id, "decision_removed", { type: "event", id: eventId }, { removed: old });
  revalidatePath(`/events/${eventId}`);
}
