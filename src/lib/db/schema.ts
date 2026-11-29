/**
 * Database structure — the company's permanent memory.
 *
 * Plain-language summary:
 * - A venue is stored ONCE (venues) and reused across years.
 * - Every fact about a venue keeps its source (venue_facts), so the app can
 *   show Verified / From website / Estimate / Ask supplier.
 * - Each event links to the venues it considered (event_candidates), quotes,
 *   polls, the final booking, expenses and feedback.
 * - Nothing important is hard-deleted; the audit_log records who did what.
 */
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  doublePrecision,
  jsonb,
  date,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// ---------- Enums ----------

export const userRole = pgEnum("user_role", ["admin", "organizer", "viewer"]);

export const eventStatus = pgEnum("event_status", [
  "draft",
  "researching",
  "shortlisting",
  "contacting",
  "comparing",
  "polling",
  "selecting",
  "booking_pending",
  "confirmed",
  "completed",
  "archived",
  "cancelled",
]);

export const supplierStatus = pgEnum("supplier_status", [
  "not_contacted",
  "email_drafted",
  "email_sent",
  "awaiting_response",
  "response_received",
  "for_evaluation",
  "shortlisted",
  "rejected",
  "selected",
]);

export const factSource = pgEnum("fact_source", [
  "google",
  "osm",
  "website",
  "supplier_quote",
  "ai_estimate",
  "manual",
]);

export const emailType = pgEnum("email_type", [
  "inquiry",
  "follow_up",
  "confirmation",
  "reply",
]);

export const emailStatus = pgEnum("email_status", [
  "draft",
  "approved",
  "copied",
  "sent",
  "received",
]);

export const pricingBasis = pgEnum("pricing_basis", ["net", "plus_plus"]);

export const pollType = pgEnum("poll_type", ["single", "ranked"]);
export const pollStatus = pgEnum("poll_status", ["draft", "open", "closed"]);

export const expenseCategory = pgEnum("expense_category", [
  "venue",
  "food",
  "transport",
  "activity",
  "other",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// ---------- People and access ----------

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: userRole("role").notNull().default("viewer"),
  passwordHash: text("password_hash").notNull(),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

export const sessions = pgTable("sessions", {
  // SHA-256 hash of the cookie token; the raw token never touches the database.
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Company defaults (single row, id = 1) ----------

export type RankingWeights = {
  budget: number;
  location: number;
  preferences: number;
  suitability: number;
  ratings: number;
  history: number;
};

export const companySettings = pgTable("company_settings", {
  id: integer("id").primaryKey(),
  companyName: text("company_name").notNull(),
  officeAddress: text("office_address").notNull(),
  officeLat: doublePrecision("office_lat"),
  officeLng: doublePrecision("office_lng"),
  officeLocationConfirmed: boolean("office_location_confirmed").notNull().default(false),
  defaultHeadcount: integer("default_headcount").notNull(),
  usdToAed: doublePrecision("usd_to_aed").notNull(),
  budgetPerPersonUsd: doublePrecision("budget_per_person_usd").notNull(),
  // Taxi fare model (Dubai Taxi tariff; editable because RTA changes the per-km rate monthly)
  taxiStartFareAed: doublePrecision("taxi_start_fare_aed").notNull(),
  taxiPerKmAed: doublePrecision("taxi_per_km_aed").notNull(),
  taxiWaitPerMinAed: doublePrecision("taxi_wait_per_min_aed").notNull(),
  taxiSalikPerGateAed: doublePrecision("taxi_salik_per_gate_aed").notNull(),
  taxiMinFareAed: doublePrecision("taxi_min_fare_aed").notNull(),
  taxiLimitOneWayAed: doublePrecision("taxi_limit_one_way_aed").notNull(),
  peoplePerTaxi: integer("people_per_taxi").notNull(),
  returnTripReimbursed: boolean("return_trip_reimbursed").notNull(),
  roadDistanceFactor: doublePrecision("road_distance_factor").notNull(),
  defaultWaitMinutes: doublePrecision("default_wait_minutes").notNull(),
  defaultSalikGates: integer("default_salik_gates").notNull(),
  defaultRadiusKm: doublePrecision("default_radius_km").notNull(),
  excludeVisitedByDefault: boolean("exclude_visited_by_default").notNull(),
  rankingWeights: jsonb("ranking_weights").$type<RankingWeights>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Venues (master list) ----------

export const venues = pgTable(
  "venues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    // Lower-cased name + area, used to recognise the same venue found again.
    dedupeKey: text("dedupe_key").notNull(),
    type: text("type"),
    brand: text("brand"),
    address: text("address"),
    area: text("area"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    externalId: text("external_id"), // e.g. Google place ID or OpenStreetMap ID
    website: text("website"),
    phone: text("phone"),
    email: text("email"),
    capacityMin: integer("capacity_min"),
    capacityMax: integer("capacity_max"),
    rating: doublePrecision("rating"),
    reviewCount: integer("review_count"),
    excludeFromRecommendations: boolean("exclude_from_recommendations").notNull().default(false),
    categories: jsonb("categories").$type<string[]>().notNull().default([]),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [uniqueIndex("venues_dedupe_key_idx").on(t.dedupeKey)]
);

export const venueFacts = pgTable("venue_facts", {
  id: uuid("id").primaryKey().defaultRandom(),
  venueId: uuid("venue_id")
    .notNull()
    .references(() => venues.id, { onDelete: "cascade" }),
  field: text("field").notNull(),
  value: text("value").notNull(),
  source: factSource("source").notNull(),
  sourceUrl: text("source_url"),
  capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  verifiedById: uuid("verified_by_id").references(() => users.id),
});

// ---------- Events ----------

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    quarter: text("quarter"), // "Q1".."Q4"
    year: integer("year"),
    status: eventStatus("status").notNull().default("draft"),
    preferredDate: date("preferred_date"),
    eventDate: date("event_date"), // the date it actually happened (past events)
    alternativeDates: jsonb("alternative_dates").$type<string[]>().notNull().default([]),
    durationHours: doublePrecision("duration_hours"),
    headcount: integer("headcount"),
    startAddress: text("start_address"),
    startLat: doublePrecision("start_lat"),
    startLng: doublePrecision("start_lng"),
    preferredArea: text("preferred_area"),
    radiusKm: doublePrecision("radius_km"),
    maxTaxiFareAed: doublePrecision("max_taxi_fare_aed"),
    maxTravelMinutes: integer("max_travel_minutes"),
    budgetPerPersonUsd: doublePrecision("budget_per_person_usd"),
    minBudgetPerPersonUsd: doublePrecision("min_budget_per_person_usd"),
    totalBudgetUsd: doublePrecision("total_budget_usd"),
    budgetIncludes: jsonb("budget_includes").$type<string[]>().notNull().default([]),
    activityDescription: text("activity_description"),
    activityCategories: jsonb("activity_categories").$type<string[]>().notNull().default([]),
    mandatoryCategories: jsonb("mandatory_categories").$type<string[]>().notNull().default([]),
    transportNotes: text("transport_notes"),
    // How the taxi limit is used: "strict" (rule out venues over it), "preference" (just scores lower), "ignore"
    taxiRule: text("taxi_rule").notNull().default("preference"),
    // How many people claim reimbursed taxis (null = everyone, 0 = nobody)
    taxiRiders: integer("taxi_riders"),
    // This event's ranking priorities (null = company defaults from Settings)
    rankingWeights: jsonb("ranking_weights").$type<RankingWeights>(),
    // "What we're looking for", in the organizer's own words (guides research)
    tasteNotes: text("taste_notes"),
    instructions: text("instructions"),
    allowRevisits: boolean("allow_revisits").notNull().default(false),
    finalVenueId: uuid("final_venue_id").references(() => venues.id),
    notes: text("notes"),
    createdById: uuid("created_by_id").references(() => users.id),
    ...timestamps,
  },
  (t) => [index("events_year_quarter_idx").on(t.year, t.quarter)]
);

export const eventPreferences = pgTable("event_preferences", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  mandatory: boolean("mandatory").notNull().default(false),
});

export const eventCandidates = pgTable(
  "event_candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id),
    distanceKm: doublePrecision("distance_km"),
    travelMinutes: integer("travel_minutes"),
    estTaxiFareAed: doublePrecision("est_taxi_fare_aed"),
    estCostPerPersonAed: doublePrecision("est_cost_per_person_aed"),
    scoreTotal: doublePrecision("score_total"),
    scoreBreakdown: jsonb("score_breakdown").$type<Record<string, number>>(),
    pros: jsonb("pros").$type<string[]>().notNull().default([]),
    cons: jsonb("cons").$type<string[]>().notNull().default([]),
    concerns: jsonb("concerns").$type<string[]>().notNull().default([]),
    explanation: text("explanation"),
    supplierStatus: supplierStatus("supplier_status").notNull().default("not_contacted"),
    shortlisted: boolean("shortlisted").notNull().default(false),
    excludedReason: text("excluded_reason"),
    // How this option was found: "osm" | "claude_import" | "library" | "manual"
    origin: text("origin").notNull().default("manual"),
    // Price for THIS event, with where it came from (never invented)
    pricePerPersonAed: doublePrecision("price_per_person_aed"),
    priceBasis: pricingBasis("price_basis").notNull().default("net"),
    priceUpliftPercent: doublePrecision("price_uplift_percent"),
    priceSource: factSource("price_source"),
    priceSourceUrl: text("price_source_url"),
    packageDetails: text("package_details"),
    // A taxi fare someone actually paid/checked overrides the estimate
    fareOverrideAed: doublePrecision("fare_override_aed"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [uniqueIndex("event_candidates_event_venue_idx").on(t.eventId, t.venueId)]
);

// ---------- Communication ----------

export const emailTemplates = pgTable("email_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: emailType("type").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  ...timestamps,
});

export const emails = pgTable("emails", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  venueId: uuid("venue_id").references(() => venues.id),
  type: emailType("type").notNull(),
  toAddress: text("to_address"),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: emailStatus("status").notNull().default("draft"),
  createdById: uuid("created_by_id").references(() => users.id),
  approvedById: uuid("approved_by_id").references(() => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  providerMessageId: text("provider_message_id"),
  threadId: text("thread_id"),
  ...timestamps,
});

export const quotes = pgTable("quotes", {
  id: uuid("id").primaryKey().defaultRandom(),
  candidateId: uuid("candidate_id")
    .notNull()
    .references(() => eventCandidates.id, { onDelete: "cascade" }),
  pricePerPersonAed: doublePrecision("price_per_person_aed"),
  totalAed: doublePrecision("total_aed"),
  pricingBasis: pricingBasis("pricing_basis").notNull().default("net"),
  inclusions: text("inclusions"),
  exclusions: text("exclusions"),
  availableDates: jsonb("available_dates").$type<string[]>().notNull().default([]),
  depositAed: doublePrecision("deposit_aed"),
  paymentTerms: text("payment_terms"),
  cancellationPolicy: text("cancellation_policy"),
  validUntil: date("valid_until"),
  sourceEmailId: uuid("source_email_id").references(() => emails.id),
  ...timestamps,
});

// ---------- Polls ----------

export const polls = pgTable("polls", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  type: pollType("type").notNull().default("single"),
  status: pollStatus("status").notNull().default("draft"),
  publicToken: text("public_token").notNull().unique(),
  deadline: timestamp("deadline", { withTimezone: true }),
  showResultsToVoters: boolean("show_results_to_voters").notNull().default(true),
  ...timestamps,
});

export const pollOptions = pgTable("poll_options", {
  id: uuid("id").primaryKey().defaultRandom(),
  pollId: uuid("poll_id")
    .notNull()
    .references(() => polls.id, { onDelete: "cascade" }),
  candidateId: uuid("candidate_id").references(() => eventCandidates.id),
  label: text("label").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const votes = pgTable(
  "votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    voterToken: text("voter_token").notNull(), // one vote per browser/device
    voterName: text("voter_name"),
    choice: uuid("choice").references(() => pollOptions.id),
    ranking: jsonb("ranking").$type<string[]>(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("votes_poll_voter_idx").on(t.pollId, t.voterToken)]
);

// ---------- Booking, money, feedback ----------

export const bookings = pgTable("bookings", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  venueId: uuid("venue_id")
    .notNull()
    .references(() => venues.id),
  quoteId: uuid("quote_id").references(() => quotes.id),
  eventDate: date("event_date"),
  eventTime: text("event_time"),
  headcount: integer("headcount"),
  pricePerPersonAed: doublePrecision("price_per_person_aed"),
  totalAed: doublePrecision("total_aed"),
  depositAed: doublePrecision("deposit_aed"),
  specialRequests: text("special_requests"),
  arrangements: text("arrangements"),
  confirmed: boolean("confirmed").notNull().default(false),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  ...timestamps,
});

export const expenses = pgTable("expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  category: expenseCategory("category").notNull(),
  description: text("description"),
  estimatedAed: doublePrecision("estimated_aed"),
  quotedAed: doublePrecision("quoted_aed"),
  actualAed: doublePrecision("actual_aed"),
  ...timestamps,
});

export const feedback = pgTable("feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  venueId: uuid("venue_id").references(() => venues.id),
  rating: integer("rating"),
  respondent: text("respondent"), // optional: who gave it, or "Team summary"
  comments: text("comments"),
  wouldReturn: boolean("would_return"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const decisions = pgTable("decisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  venueId: uuid("venue_id").references(() => venues.id),
  decision: text("decision").notNull(), // e.g. "selected", "rejected", "shortlisted"
  reason: text("reason"),
  decidedById: uuid("decided_by_id").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt)]
);

// ---------- Tailoring: what the organizer liked or didn't like in suggestions ----------

export const researchSignals = pgTable(
  "research_signals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // "like" | "dislike"
    name: text("name").notNull(), // the suggestion's name
    descriptor: text("descriptor"), // e.g. "Escape room", "Restaurant (italian)"
    venueId: uuid("venue_id").references(() => venues.id, { onDelete: "set null" }),
    externalId: text("external_id"), // e.g. "osm:node/123" for map results
    reason: text("reason"),
    createdById: uuid("created_by_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("research_signals_event_idx").on(t.eventId)]
);
