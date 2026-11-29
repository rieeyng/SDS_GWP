import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { companySettings } from "./db/schema";
import { DEFAULT_SETTINGS } from "./defaults";

export type Settings = typeof companySettings.$inferSelect;

/** Company defaults (single row). Creates it from the agreed defaults if missing. */
export async function getSettings(): Promise<Settings> {
  const db = await getDb();
  const [row] = await db.select().from(companySettings).where(eq(companySettings.id, 1));
  if (row) return row;
  const [created] = await db.insert(companySettings).values(DEFAULT_SETTINGS).returning();
  return created;
}
