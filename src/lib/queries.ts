import "server-only";
import { and, asc, avg, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "./db/client";
import { events, venues, users, auditLog, expenses, feedback, decisions } from "./db/schema";
import { isUuid } from "./validation";

// ---------- Events ----------

export type EventFilters = { q?: string; year?: string; status?: string };

export async function listEvents(f: EventFilters = {}) {
  const db = await getDb();
  const where: SQL[] = [];
  if (f.q?.trim()) {
    const like = `%${f.q.trim()}%`;
    where.push(
      or(ilike(events.name, like), ilike(venues.name, like), ilike(events.activityDescription, like), ilike(venues.area, like))!
    );
  }
  if (f.year && /^\d{4}$/.test(f.year)) where.push(eq(events.year, Number(f.year)));
  if (f.status === "past") where.push(sql`${events.status} in ('completed','archived')`);
  if (f.status === "active") where.push(sql`${events.status} not in ('completed','archived','cancelled')`);
  if (f.status === "cancelled") where.push(eq(events.status, "cancelled"));

  const costs = db
    .select({
      eventId: expenses.eventId,
      actual: sql<number>`sum(${expenses.actualAed})`.as("actual"),
      estimated: sql<number>`sum(${expenses.estimatedAed})`.as("estimated"),
    })
    .from(expenses)
    .groupBy(expenses.eventId)
    .as("costs");
  const ratings = db
    .select({ eventId: feedback.eventId, avgRating: avg(feedback.rating).as("avg_rating"), n: count(feedback.rating).as("n") })
    .from(feedback)
    .groupBy(feedback.eventId)
    .as("ratings");

  return db
    .select({
      id: events.id,
      name: events.name,
      quarter: events.quarter,
      year: events.year,
      status: events.status,
      eventDate: events.eventDate,
      headcount: events.headcount,
      activityDescription: events.activityDescription,
      activityCategories: events.activityCategories,
      venueId: venues.id,
      venueName: venues.name,
      venueArea: venues.area,
      actualCostAed: costs.actual,
      avgRating: ratings.avgRating,
      ratingCount: ratings.n,
    })
    .from(events)
    .leftJoin(venues, eq(events.finalVenueId, venues.id))
    .leftJoin(costs, eq(costs.eventId, events.id))
    .leftJoin(ratings, eq(ratings.eventId, events.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(events.year), desc(events.quarter), desc(events.eventDate), desc(events.createdAt));
}

export async function eventYears() {
  const db = await getDb();
  const rows = await db.selectDistinct({ year: events.year }).from(events).orderBy(desc(events.year));
  return rows.map((r) => r.year).filter((y): y is number => y != null);
}

export async function getEvent(id: string) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ event: events, venue: venues })
    .from(events)
    .leftJoin(venues, eq(events.finalVenueId, venues.id))
    .where(eq(events.id, id));
  if (!row) return null;
  const [exp, fb, dec] = await Promise.all([
    db.select().from(expenses).where(eq(expenses.eventId, id)).orderBy(asc(expenses.createdAt)),
    db.select().from(feedback).where(eq(feedback.eventId, id)).orderBy(desc(feedback.createdAt)),
    db
      .select({ d: decisions, venueName: venues.name, by: users.name })
      .from(decisions)
      .leftJoin(venues, eq(decisions.venueId, venues.id))
      .leftJoin(users, eq(decisions.decidedById, users.id))
      .where(eq(decisions.eventId, id))
      .orderBy(desc(decisions.createdAt)),
  ]);
  return { ...row, expenses: exp, feedback: fb, decisions: dec };
}

// ---------- Venues ----------

export type VenueFilters = { q?: string; show?: string; sort?: string };

export async function listVenues(f: VenueFilters = {}) {
  const db = await getDb();
  const where: SQL[] = [];
  if (f.q?.trim()) {
    const like = `%${f.q.trim()}%`;
    where.push(or(ilike(venues.name, like), ilike(venues.area, like), ilike(venues.type, like), ilike(venues.brand, like))!);
  }
  if (f.show === "excluded") where.push(eq(venues.excludeFromRecommendations, true));
  if (f.show === "available") where.push(eq(venues.excludeFromRecommendations, false));

  const ratings = db
    .select({ venueId: feedback.venueId, avgRating: avg(feedback.rating).as("avg_rating"), n: count(feedback.rating).as("n") })
    .from(feedback)
    .groupBy(feedback.venueId)
    .as("vr");

  const rows = await db
    .select({ v: venues, teamRating: ratings.avgRating, teamRatingCount: ratings.n })
    .from(venues)
    .leftJoin(ratings, eq(ratings.venueId, venues.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(f.sort === "rating" ? sql`${ratings.avgRating} desc nulls last` : f.sort === "recent" ? desc(venues.createdAt) : asc(venues.name));

  const used = await db
    .select({ venueId: events.finalVenueId, id: events.id, name: events.name, year: events.year, quarter: events.quarter })
    .from(events);
  return rows.map(({ v, teamRating, teamRatingCount }) => ({
    ...v,
    teamRating: teamRating == null ? null : Number(teamRating),
    teamRatingCount: Number(teamRatingCount ?? 0),
    usedIn: used.filter((u) => u.venueId === v.id),
  }));
}

export async function getVenue(id: string) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [v] = await db.select().from(venues).where(eq(venues.id, id));
  if (!v) return null;
  const [evs, fb, dec] = await Promise.all([
    db.select().from(events).where(eq(events.finalVenueId, id)).orderBy(desc(events.year), desc(events.quarter)),
    db
      .select({ f: feedback, eventName: events.name })
      .from(feedback)
      .leftJoin(events, eq(feedback.eventId, events.id))
      .where(eq(feedback.venueId, id))
      .orderBy(desc(feedback.createdAt)),
    db
      .select({ d: decisions, eventName: events.name })
      .from(decisions)
      .leftJoin(events, eq(decisions.eventId, events.id))
      .where(eq(decisions.venueId, id))
      .orderBy(desc(decisions.createdAt)),
  ]);
  const rated = fb.filter((x) => x.f.rating != null);
  const teamRating = rated.length ? rated.reduce((a, x) => a + (x.f.rating ?? 0), 0) / rated.length : null;
  return { venue: v, events: evs, feedback: fb, decisions: dec, teamRating, teamRatingCount: rated.length };
}

export async function venueOptions() {
  const db = await getDb();
  return db
    .select({ id: venues.id, name: venues.name, area: venues.area })
    .from(venues)
    .orderBy(asc(venues.name));
}

// ---------- Dashboard / audit ----------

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
