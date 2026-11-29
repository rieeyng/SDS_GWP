import { describe, expect, it } from "vitest";
import { headerToKey, parseDate, validateRows } from "./import";
import { venueDedupeKey } from "./venues";

const none = { venueKeys: new Set<string>(), eventKeys: new Set<string>() };

describe("import headers", () => {
  it("maps template headers and common variations", () => {
    expect(headerToKey("Total cost (AED)")).toBe("totalCost");
    expect(headerToKey("  total COST aed ")).toBe("totalCost");
    expect(headerToKey("Headcount")).toBe("participants");
    expect(headerToKey("Exclude venue (Yes/No)")).toBe("exclude");
    expect(headerToKey("Something else")).toBeUndefined();
  });
});

describe("dates", () => {
  it("accepts ISO and day-first dates, rejects impossible ones", () => {
    expect(parseDate("2026-08-14")).toBe("2026-08-14");
    expect(parseDate("14/08/2026")).toBe("2026-08-14");
    expect(parseDate("2026-08-14T00:00:00.000Z")).toBe("2026-08-14");
    expect(parseDate("31/02/2026")).toBe("bad");
    expect(parseDate("August 14")).toBe("bad");
    expect(parseDate("")).toBeNull();
  });
});

describe("row validation", () => {
  it("accepts a complete row and computes total from per-person cost", () => {
    const [r] = validateRows(
      [{ row: 2, raw: { quarter: "q2", year: 2026, venue: "Bounce", area: "Al Quoz", participants: 25, costPerPerson: "180", rating: 4.5, exclude: "no" } }],
      none
    );
    expect(r.status).toBe("ok");
    expect(r.data?.quarter).toBe("Q2");
    expect(r.data?.totalCostAed).toBe(4500);
    expect(r.data?.rating).toBe(5);
    expect(r.data?.ratingNote).toContain("4.5");
    expect(r.data?.exclude).toBe(false);
    expect(r.venueMatch).toBe("new");
  });

  it("reports clear errors", () => {
    const [r] = validateRows([{ row: 3, raw: { quarter: "Q5", year: "26", participants: "many", rating: 7, date: "2025-01-01" } }], none);
    expect(r.status).toBe("error");
    expect(r.errors).toEqual(
      expect.arrayContaining([
        "Quarter must be Q1, Q2, Q3 or Q4.",
        "Year must be a 4-digit year.",
        "Participants must be a whole number.",
        "Team rating must be between 1 and 5.",
      ])
    );
  });

  it("flags a date in a different year", () => {
    const [r] = validateRows([{ row: 2, raw: { quarter: "Q1", year: 2026, date: "2025-03-01" } }], none);
    expect(r.errors[0]).toContain("Year says 2026");
  });

  it("skips blank lines", () => {
    expect(validateRows([{ row: 5, raw: { quarter: "", venue: null } }], none)).toHaveLength(0);
  });

  it("detects events already in the app and repeated in the file", () => {
    const key = venueDedupeKey("Andaz Dubai The Palm", "Palm Jumeirah");
    const existing = { venueKeys: new Set([key]), eventKeys: new Set([`Q3|2026|${key}`]) };
    const rows = validateRows(
      [
        { row: 2, raw: { quarter: "Q3", year: 2026, venue: "ANDAZ Dubai – The Palm", area: "Palm Jumeirah" } },
        { row: 3, raw: { quarter: "Q4", year: 2025, venue: "Andaz Dubai The Palm", area: "Palm Jumeirah" } },
        { row: 4, raw: { quarter: "Q4", year: 2025, venue: "Andaz Dubai The Palm", area: "Palm Jumeirah" } },
      ],
      existing
    );
    expect(rows.map((r) => r.status)).toEqual(["duplicate", "ok", "duplicate"]);
    expect(rows[1].venueMatch).toBe("existing");
  });

  it("warns when totals disagree and keeps the total", () => {
    const [r] = validateRows([{ row: 2, raw: { quarter: "Q1", year: 2026, participants: 20, totalCost: "5,000", costPerPerson: 100 } }], none);
    expect(r.data?.totalCostAed).toBe(5000);
    expect(r.warnings[0]).toContain("doesn't match");
  });

  it("matches categories case-insensitively and warns on unknown ones", () => {
    const [r] = validateRows([{ row: 2, raw: { quarter: "Q1", year: 2026, categories: "outdoor, team BUILDING, karaoke" } }], none);
    expect(r.data?.categories).toEqual(["Outdoor", "Team building"]);
    expect(r.warnings.some((w) => w.includes("karaoke"))).toBe(true);
  });
});
