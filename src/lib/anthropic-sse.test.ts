import { describe, expect, it } from "vitest";
import { applyEvent, newStreamState, splitSse } from "./anthropic-sse";
import { buildResearchBrief } from "./research";

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

describe("reading Claude's streamed reply", () => {
  it("collects text, web searches and the stop reason, even across split chunks", () => {
    const raw =
      sse("message_start", { type: "message_start", message: {} }) +
      sse("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "server_tool_use", id: "s1", name: "web_search", input: {} } }) +
      sse("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"query":"team ' } }) +
      sse("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: 'building Dubai"}' } }) +
      sse("content_block_stop", { type: "content_block_stop", index: 0 }) +
      sse("content_block_start", { type: "content_block_start", index: 1, content_block: { type: "web_search_tool_result" } }) +
      sse("content_block_stop", { type: "content_block_stop", index: 1 }) +
      sse("content_block_start", { type: "content_block_start", index: 2, content_block: { type: "text", text: "" } }) +
      sse("content_block_delta", { type: "content_block_delta", index: 2, delta: { type: "text_delta", text: '{"venues": [' } }) +
      sse("content_block_delta", { type: "content_block_delta", index: 2, delta: { type: "text_delta", text: "]}" } }) +
      sse("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn" } }) +
      sse("message_stop", { type: "message_stop" });

    const state = newStreamState();
    const updates: string[] = [];
    let buf = "";
    // feed in awkward 37-character chunks
    for (let i = 0; i < raw.length; i += 37) {
      buf += raw.slice(i, i + 37);
      const { events, rest } = splitSse(buf);
      buf = rest;
      for (const e of events) {
        const u = applyEvent(state, e);
        if (u) updates.push(u.type === "search" ? `search:${u.query}` : u.type);
      }
    }
    expect(state.text).toBe('{"venues": []}');
    expect(state.searches).toEqual(["team building Dubai"]);
    expect(state.stopReason).toBe("end_turn");
    expect(updates).toContain("search:team building Dubai");
    expect(updates.at(-1)).toBe("done");
  });

  it("reports API errors sent inside the stream", () => {
    const state = newStreamState();
    const { events } = splitSse(sse("error", { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }));
    const u = applyEvent(state, events[0]);
    expect(u).toEqual({ type: "error", message: "Overloaded" });
  });
});

describe("tailored research brief", () => {
  const base = {
    eventName: "Q1 2027 Team Activity",
    preferredDate: null,
    alternativeDates: [],
    durationHours: null,
    headcount: 28,
    officeAddress: "Dubai Media City",
    officeLat: 25.09,
    officeLng: 55.15,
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
    instructions: null,
    excludedVenues: [],
    alreadyConsidered: ["Vapiano"],
  };

  it("puts budget first, keeps distance flexible and includes likes, dislikes and own words", () => {
    const b = buildResearchBrief({
      ...base,
      taxiRule: "ignore",
      budgetFirst: true,
      tasteNotes: "Hands-on and active",
      liked: [{ name: "Clueless Escape Rooms", descriptor: "Escape room" }],
      disliked: [{ name: "Circle", descriptor: "Restaurant (sandwich)", reason: "Too casual" }],
      focus: { kind: "similar" },
      count: "3–5",
      skip: ["Bounce"],
    });
    expect(b).toContain("BUDGET (our most important criterion)");
    expect(b).toContain("Distance is flexible");
    expect(b).not.toContain("Taxi fares");
    expect(b).toContain("Hands-on and active");
    expect(b).toContain("find different places that are similar to them");
    expect(b).toContain("Circle (Restaurant (sandwich)) — Too casual");
    expect(b).toContain("ALREADY SEEN (don't repeat — suggest different places): Vapiano; Bounce");
    expect(b).toContain("Aim for 3–5 options");
  });

  it("mentions only the people who claim taxis, as a preference", () => {
    const b = buildResearchBrief({ ...base, taxiRule: "preference", taxiRiders: 8 });
    expect(b).toContain("Taxi fares for 8 of the 28 people");
    expect(b).toContain("is ideal");
    expect(b).toContain("a great option a bit further away is still welcome");
  });
});

describe("search location fallback", () => {
  it("recognises the API rejecting the search location", async () => {
    const { isLocationRejection } = await import("./anthropic-sse");
    expect(isLocationRejection(400, '{"error":{"message":"tools.0.web_search_20250305: Country code AE is not supported."}}')).toBe(true);
    expect(isLocationRejection(400, '{"error":{"message":"max_tokens: too large"}}')).toBe(false);
    expect(isLocationRejection(401, "country")).toBe(false);
  });
});

describe("API key paste mistakes", () => {
  it("cleans quotes, variable names and line breaks, and shows only a fingerprint", async () => {
    const { cleanApiKey, keyFingerprint } = await import("./anthropic-sse");
    const k = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz-1234";
    expect(cleanApiKey(`"${k}"`)).toBe(k);
    expect(cleanApiKey(`ANTHROPIC_API_KEY=${k}`)).toBe(k);
    expect(cleanApiKey(`export ANTHROPIC_API_KEY="${k}"\n`)).toBe(k);
    expect(cleanApiKey(` ${k.slice(0, 20)}\n${k.slice(20)} `)).toBe(k);
    expect(cleanApiKey(`Bearer ${k}`)).toBe(k);
    expect(keyFingerprint(k)).toBe(`sk-ant-api…1234 (${k.length} characters)`);
    expect(keyFingerprint(k)).not.toContain("abcdefghij");
  });
});
