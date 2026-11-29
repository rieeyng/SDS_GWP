/**
 * Loads the starting data. Safe to run many times: it only adds what is missing
 * and never overwrites anything you have edited in the app.
 *
 * Only facts the organizer actually provided are recorded. Unknown details
 * (date, cost, activity, feedback) are left empty — never guessed.
 */
import { eq } from "drizzle-orm";
import type { Database } from "./client";
import { companySettings, events, venues } from "./schema";
import { DEFAULT_SETTINGS } from "../defaults";
import { venueDedupeKey } from "../venues";

export async function seed(db: Database) {
  const existing = await db.select({ id: companySettings.id }).from(companySettings).where(eq(companySettings.id, 1));
  if (existing.length === 0) {
    await db.insert(companySettings).values(DEFAULT_SETTINGS);
  }

  // First company-memory record, provided by the organizer:
  // Q3 2026 team activity at Andaz Dubai The Palm, 23 people.
  const andazKey = venueDedupeKey("Andaz Dubai The Palm", "Palm Jumeirah");
  let [andaz] = await db.select().from(venues).where(eq(venues.dedupeKey, andazKey));
  if (!andaz) {
    [andaz] = await db
      .insert(venues)
      .values({
        name: "Andaz Dubai The Palm",
        brand: "Hyatt",
        area: "Palm Jumeirah",
        dedupeKey: andazKey,
        type: "Hotel",
        excludeFromRecommendations: true,
        notes: "Venue of the Q3 2026 team activity. Excluded from recommendations by default.",
      })
      .returning();
  }

  const q3 = await db.select({ id: events.id }).from(events).where(eq(events.finalVenueId, andaz.id));
  if (q3.length === 0) {
    await db.insert(events).values({
      name: "Q3 2026 Team Activity",
      quarter: "Q3",
      year: 2026,
      status: "completed",
      headcount: 23,
      finalVenueId: andaz.id,
      notes: "Recorded from the organizer's information. Date, activity, costs and feedback not yet known.",
    });
  }
}
