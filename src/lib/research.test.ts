import { describe, expect, it } from "vitest";
import { buildQuery, filtersFor, mergePlaces, parseElements, type OsmElement } from "./osm";
import { buildResearchBrief, extractJson, validateResearch } from "./research";
import { ACTIVITY_CATEGORIES } from "./defaults";

describe("OpenStreetMap search", () => {
  it("builds one small query per activity filter, de-duplicated", () => {
    const f = filtersFor(["Team building", "Indoor"]);
    expect(f.find((x) => x.filter.value === "escape_game")?.categories).toEqual(["Team building", "Indoor"]);
    const q = buildQuery(f[0].filter, 25.0935, 55.1516, 8);
    expect(q).toContain('nwr["leisure"="escape_game"]["name"](around:8000,25.093500,55.151600)');
    expect(buildQuery(f[0].filter, 25, 55, 3, 80, "Italian, pizza")).toContain('["cuisine"~"(^|;)italian($|;)"]');
  });

  it("turns map results into places with contacts and a source link", () => {
    const els: OsmElement[] = [
      { type: "node", id: 1, lat: 25.13, lon: 55.18, tags: { name: "خيمة", "name:en": "Khaymat Al Bahar", phone: "+971 4 3666730; +971 4 111", website: "www.jumeirah.com/x", cuisine: "arab;lebanese", "addr:street": "Al Qasr", capacity: "120" } },
      { type: "way", id: 2, center: { lat: 25.09, lon: 55.15 }, tags: { name: "Circle" } },
      { type: "node", id: 3, lat: 25.1, lon: 55.1, tags: { amenity: "restaurant" } }, // no name → skipped
    ];
    const places = parseElements(els, { key: "amenity", value: "restaurant", label: "Restaurant" }, ["Restaurants & dining"]);
    expect(places).toHaveLength(2);
    expect(places[0]).toMatchObject({
      name: "Khaymat Al Bahar",
      phone: "+971 4 3666730",
      website: "https://www.jumeirah.com/x",
      cuisine: "arab, lebanese",
      capacity: 120,
      osmUrl: "https://www.openstreetmap.org/node/1",
    });
    expect(places[1]).toMatchObject({ lat: 25.09, lng: 55.15, email: null });
  });

  it("merges the same place found by two searches", () => {
    const p = { osmId: "node/1", osmUrl: "", name: "A", kind: "Bowling", lat: 1, lng: 1, address: null, area: null, phone: null, website: null, email: null, cuisine: null, openingHours: null, capacity: null };
    const merged = mergePlaces([[{ ...p, categories: ["Indoor"] }], [{ ...p, categories: ["Team building"] }]]);
    expect(merged).toHaveLength(1);
    expect(merged[0].categories).toEqual(["Indoor", "Team building"]);
  });
});

describe("research brief", () => {
  const brief = buildResearchBrief({
    eventName: "Q1 2027 Team Activity",
    preferredDate: "2027-02-18",
    alternativeDates: ["2027-02-25"],
    durationHours: 4,
    headcount: 28,
    officeAddress: "Butterfly Building, Dubai Media City",
    officeLat: 25.0935,
    officeLng: 55.1516,
    radiusKm: 8,
    preferredArea: null,
    taxiLimitAed: 30,
    taxiStartFareAed: 5,
    taxiPerKmAed: 2.19,
    taxiMinFareAed: 12,
    budgetPerPersonAed: 220.35,
    venueBudgetPerPersonAed: 205.35,
    categories: ["Team building"],
    mandatoryCategories: [],
    instructions: "Halal food options",
    excludedVenues: ["Andaz Dubai The Palm"],
    alreadyConsidered: [],
  });
  it("states the requirements, exclusions and the no-invention rules", () => {
    expect(brief).toContain("28 people");
    expect(brief).toContain("AED 205.35 per person");
    expect(brief).toContain("roughly 11 km");
    expect(brief).toContain("DO NOT SUGGEST (the team has been there): Andaz Dubai The Palm");
    expect(brief).toContain("Never invent");
    expect(brief).toContain("Halal food options");
  });
});

describe("reading Claude's answer", () => {
  const good = {
    name: "Escape Hunt",
    area: "Dubai Mall",
    lat: 25.197,
    lng: 55.279,
    categories: ["team building", "Karaoke"],
    website: "https://escapehunt.com/ae/dubai/",
    email: "dubai@example.com",
    capacityMin: 2,
    capacityMax: 60,
    pricePerPersonAed: "AED 150",
    priceBasis: "net",
    priceSourceUrl: "https://escapehunt.com/ae/dubai/prices",
    sourceUrls: ["https://escapehunt.com/ae/dubai/"],
  };

  it("finds JSON inside code fences and extra text", () => {
    expect(extractJson('Here you go:\n```json\n{"venues": []}\n```\nThanks')).toEqual({ venues: [] });
    expect(() => extractJson("no json here")).toThrow();
  });

  it("accepts a sourced venue and normalises categories and price", () => {
    const { rows } = validateResearch(JSON.stringify({ venues: [good] }), ACTIVITY_CATEGORIES);
    expect(rows[0].status).toBe("ok");
    expect(rows[0].venue?.categories).toEqual(["Team building"]);
    expect(rows[0].venue?.pricePerPersonAed).toBe(150);
    expect(rows[0].venue?.priceIsEstimate).toBe(false);
  });

  it("rejects entries without any source link", () => {
    const { rows } = validateResearch(JSON.stringify({ venues: [{ name: "Made Up Place", sourceUrls: [] }] }), ACTIVITY_CATEGORIES);
    expect(rows[0].status).toBe("error");
    expect(rows[0].errors[0]).toContain("No source link");
  });

  it("treats an unsourced price as an estimate and drops bad fields", () => {
    const { rows } = validateResearch(
      JSON.stringify([{ ...good, priceSourceUrl: null, email: "not-an-email", lat: 48.8, capacityMin: 80 }]),
      ACTIVITY_CATEGORIES
    );
    expect(rows[0].status).toBe("error"); // latitude outside the UAE
    const { rows: r2 } = validateResearch(JSON.stringify([{ ...good, priceSourceUrl: null, email: "not-an-email", capacityMin: 80 }]), ACTIVITY_CATEGORIES);
    expect(r2[0].status).toBe("ok");
    expect(r2[0].venue?.priceIsEstimate).toBe(true);
    expect(r2[0].venue?.email).toBeNull();
    expect(r2[0].venue?.capacityMin).toBeNull();
    expect(r2[0].warnings.join(" ")).toContain("estimate");
  });

  it("explains unreadable input", () => {
    expect(validateResearch("oops", ACTIVITY_CATEGORIES).error).toContain("Couldn't read");
    expect(validateResearch('{"venues": []}', ACTIVITY_CATEGORIES).error).toContain("no venues");
  });
});
