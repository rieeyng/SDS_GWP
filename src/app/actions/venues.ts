"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { venues } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { venueDedupeKey } from "@/lib/venues";
import { firstError, isUuid, optEmail, optInt, optNum, optText, optUrl, reqText } from "@/lib/validation";
import type { FormState } from "./types";

const venueSchema = z
  .object({
    name: reqText("Venue name", 200),
    type: optText(100),
    brand: optText(100),
    area: optText(100),
    address: optText(500),
    lat: optNum("Latitude", -90, 90),
    lng: optNum("Longitude", -180, 180),
    website: optUrl,
    phone: optText(50),
    email: optEmail,
    capacityMin: optInt("Minimum capacity", 0, 100000),
    capacityMax: optInt("Maximum capacity", 0, 100000),
    rating: optNum("Rating", 0, 5),
    reviewCount: optInt("Review count", 0, 10_000_000),
    notes: optText(4000),
  })
  .refine((v) => v.capacityMin == null || v.capacityMax == null || v.capacityMin <= v.capacityMax, {
    message: "Minimum capacity can't be more than maximum capacity.",
  })
  .refine((v) => (v.lat == null) === (v.lng == null), { message: "Enter both latitude and longitude, or neither." });

export type VenueInput = z.infer<typeof venueSchema>;

export async function saveVenue(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser(["admin", "organizer"]);
  const id = formData.get("id");
  const parsed = venueSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const v = parsed.data;
  const dedupeKey = venueDedupeKey(v.name, v.area);
  const values = {
    ...v,
    dedupeKey,
    excludeFromRecommendations: formData.get("excludeFromRecommendations") === "on",
    updatedAt: new Date(),
  };

  const db = await getDb();
  // Same venue already in the library? (recognised by name + area)
  const clash = await db
    .select({ id: venues.id, name: venues.name })
    .from(venues)
    .where(isUuid(id) ? and(eq(venues.dedupeKey, dedupeKey), ne(venues.id, id)) : eq(venues.dedupeKey, dedupeKey));
  if (clash[0]) {
    return { error: `"${clash[0].name}" is already in the venue library. Open it instead of adding it twice.`, message: clash[0].id };
  }

  if (isUuid(id)) {
    await db.update(venues).set(values).where(eq(venues.id, id));
    await audit(me.id, "venue_updated", { type: "venue", id }, { name: v.name });
    revalidatePath("/venues");
    revalidatePath(`/venues/${id}`);
    return { ok: true, message: "Venue saved." };
  }
  const [created] = await db.insert(venues).values(values).returning({ id: venues.id });
  await audit(me.id, "venue_created", { type: "venue", id: created.id }, { name: v.name });
  revalidatePath("/venues");
  redirect(`/venues/${created.id}?created=1`);
}

/** Quick switch: exclude a venue from recommendations, or allow it again. */
export async function setVenueExcluded(formData: FormData) {
  const me = await requireUser(["admin", "organizer"]);
  const id = formData.get("id");
  if (!isUuid(id)) return;
  const exclude = formData.get("exclude") === "1";
  const db = await getDb();
  await db.update(venues).set({ excludeFromRecommendations: exclude, updatedAt: new Date() }).where(eq(venues.id, id));
  await audit(me.id, exclude ? "venue_excluded" : "venue_allowed", { type: "venue", id });
  revalidatePath("/venues");
  revalidatePath(`/venues/${id}`);
  revalidatePath("/events", "layout");
}
