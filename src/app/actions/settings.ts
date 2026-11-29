"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { companySettings } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getSettings } from "@/lib/settings";
import type { FormState } from "./types";

const num = (label: string, min = 0, max = 1_000_000) =>
  z.coerce
    .number({ error: `${label} must be a number.` })
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} must be at most ${max}.`);
const int = (label: string, min = 0, max = 100_000) => num(label, min, max).int(`${label} must be a whole number.`);
const optNum = (label: string, min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : v), num(label, min, max).nullable());

const schema = z.object({
  companyName: z.string().trim().min(1, "Company name is required."),
  officeAddress: z.string().trim().min(5, "Office address is required."),
  officeLat: optNum("Office latitude", -90, 90),
  officeLng: optNum("Office longitude", -180, 180),
  defaultHeadcount: int("Headcount", 1, 1000),
  usdToAed: num("Exchange rate", 0.01, 100),
  budgetPerPersonUsd: num("Budget per person", 0, 100_000),
  taxiStartFareAed: num("Starting fare", 0, 100),
  taxiPerKmAed: num("Rate per km", 0.01, 100),
  taxiWaitPerMinAed: num("Waiting rate", 0, 100),
  taxiSalikPerGateAed: num("Salik per gate", 0, 100),
  taxiMinFareAed: num("Minimum fare", 0, 100),
  taxiLimitOneWayAed: num("Taxi limit", 1, 1000),
  peoplePerTaxi: int("People per taxi", 1, 10),
  roadDistanceFactor: num("Road distance factor", 1, 3),
  defaultWaitMinutes: num("Waiting minutes", 0, 120),
  defaultSalikGates: int("Salik gates", 0, 20),
  defaultRadiusKm: num("Search radius", 0.5, 200),
  w_budget: int("Budget weight", 0, 100),
  w_location: int("Location weight", 0, 100),
  w_preferences: int("Preferences weight", 0, 100),
  w_suitability: int("Suitability weight", 0, 100),
  w_ratings: int("Ratings weight", 0, 100),
  w_history: int("History weight", 0, 100),
});

export async function saveSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser(["admin", "organizer"]);
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const d = parsed.data;
  const weights = {
    budget: d.w_budget,
    location: d.w_location,
    preferences: d.w_preferences,
    suitability: d.w_suitability,
    ratings: d.w_ratings,
    history: d.w_history,
  };
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  if (total !== 100) return { error: `Ranking weights must add up to 100% (currently ${total}%).` };
  if ((d.officeLat == null) !== (d.officeLng == null)) {
    return { error: "Enter both latitude and longitude, or leave both empty." };
  }

  const before = await getSettings();
  const locationChanged = before.officeLat !== d.officeLat || before.officeLng !== d.officeLng;
  const values = {
    companyName: d.companyName,
    officeAddress: d.officeAddress,
    officeLat: d.officeLat,
    officeLng: d.officeLng,
    officeLocationConfirmed:
      d.officeLat != null && (formData.get("officeLocationConfirmed") === "on" || (!locationChanged && before.officeLocationConfirmed)),
    defaultHeadcount: d.defaultHeadcount,
    usdToAed: d.usdToAed,
    budgetPerPersonUsd: d.budgetPerPersonUsd,
    taxiStartFareAed: d.taxiStartFareAed,
    taxiPerKmAed: d.taxiPerKmAed,
    taxiWaitPerMinAed: d.taxiWaitPerMinAed,
    taxiSalikPerGateAed: d.taxiSalikPerGateAed,
    taxiMinFareAed: d.taxiMinFareAed,
    taxiLimitOneWayAed: d.taxiLimitOneWayAed,
    peoplePerTaxi: d.peoplePerTaxi,
    returnTripReimbursed: formData.get("returnTripReimbursed") === "on",
    roadDistanceFactor: d.roadDistanceFactor,
    defaultWaitMinutes: d.defaultWaitMinutes,
    defaultSalikGates: d.defaultSalikGates,
    defaultRadiusKm: d.defaultRadiusKm,
    excludeVisitedByDefault: formData.get("excludeVisitedByDefault") === "on",
    rankingWeights: weights,
  };

  // Record exactly what changed in the audit log.
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, v] of Object.entries(values)) {
    const old = (before as Record<string, unknown>)[k];
    if (JSON.stringify(old) !== JSON.stringify(v)) changes[k] = { from: old, to: v };
  }

  const db = await getDb();
  await db.update(companySettings).set({ ...values, updatedAt: new Date() }).where(eq(companySettings.id, 1));
  if (Object.keys(changes).length) await audit(me.id, "settings_updated", { type: "settings", id: "1" }, changes);
  revalidatePath("/", "layout");
  return { ok: true, message: Object.keys(changes).length ? "Settings saved." : "No changes to save." };
}

export type GeocodeResult = { lat: number; lng: number; label: string } | { error: string };

/**
 * Looks up an address on OpenStreetMap (free, no key). The result is only a
 * suggestion — the organizer confirms it on the map before it is used.
 */
export async function lookupAddress(address: string): Promise<GeocodeResult> {
  await requireUser(["admin", "organizer"]);
  const q = address.trim();
  if (q.length < 5) return { error: "Enter an address first." };
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ae&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "SDS-AWP-Planner/0.1 (internal event planning tool)" },
      cache: "no-store",
    });
    if (!res.ok) return { error: `Address lookup failed (${res.status}). You can type the coordinates instead.` };
    const data = (await res.json()) as { lat: string; lon: string; display_name: string }[];
    if (!data.length) return { error: "No match found. Try a shorter address, e.g. 'Dubai Media City'." };
    return { lat: Number(data[0].lat), lng: Number(data[0].lon), label: data[0].display_name };
  } catch {
    return { error: "Couldn't reach the address lookup service. You can type the coordinates instead." };
  }
}

/** Settings → Integrations → Test connection (admins only). */
export async function testClaudeConnection(): Promise<{ ok: boolean; message: string }> {
  const me = await requireUser(["admin"]);
  const { testConnection } = await import("@/lib/anthropic");
  const r = await testConnection();
  await audit(me.id, "integration_tested", { type: "settings" }, { ok: r.ok });
  return r;
}
