import "server-only";
import { count, desc, eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { events, venues, users, auditLog } from "./db/schema";

export async function listEvents() {
  const db = await getDb();
  return db
    .select({
      id: events.id,
      name: events.name,
      quarter: events.quarter,
      year: events.year,
      status: events.status,
      preferredDate: events.preferredDate,
      headcount: events.headcount,
      venueId: venues.id,
      venueName: venues.name,
    })
    .from(events)
    .leftJoin(venues, eq(events.finalVenueId, venues.id))
    .orderBy(desc(events.year), desc(events.quarter), desc(events.createdAt));
}

export async function getEvent(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ event: events, venue: venues })
    .from(events)
    .leftJoin(venues, eq(events.finalVenueId, venues.id))
    .where(eq(events.id, id));
  return row ?? null;
}

export async function listVenues() {
  const db = await getDb();
  const all = await db.select().from(venues).orderBy(venues.name);
  const used = await db
    .select({ venueId: events.finalVenueId, name: events.name, year: events.year, quarter: events.quarter })
    .from(events);
  return all.map((v) => ({
    ...v,
    usedIn: used.filter((u) => u.venueId === v.id).map((u) => u.name),
  }));
}

export async function dashboardCounts() {
  const db = await getDb();
  const [[e], [v], [ex], [u]] = await Promise.all([
    db.select({ n: count() }).from(events),
    db.select({ n: count() }).from(venues),
    db.select({ n: count() }).from(venues).where(eq(venues.excludeFromRecommendations, true)),
    db.select({ n: count() }).from(users).where(eq(users.active, true)),
  ]);
  return { events: e.n, venues: v.n, excludedVenues: ex.n, activeUsers: u.n };
}

export async function recentAudit(limit = 20) {
  const db = await getDb();
  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      entityType: auditLog.entityType,
      details: auditLog.details,
      createdAt: auditLog.createdAt,
      userName: users.name,
    })
    .from(auditLog)
    .leftJoin(users, eq(auditLog.userId, users.id))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit);
}
