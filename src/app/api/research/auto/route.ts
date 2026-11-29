/**
 * POST /api/research/auto — one automatic research request (one focus area).
 * Streams progress as lines of JSON so the browser can show what's happening:
 *   {"type":"progress","text":"Searching: …"}  …  {"type":"result","text":"…"} | {"type":"error","message":"…"}
 * Each request is kept short (a few web searches) to stay within hosting time limits;
 * the browser runs several in a row.
 */
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { autoResearchConfig, runResearch } from "@/lib/anthropic";
import { loadPlanning, researchContext } from "@/lib/planning";
import { buildResearchBrief } from "@/lib/research";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const TIME_BUDGET_MS = 55_000;

const bodySchema = z.object({
  eventId: z.string().refine(isUuid),
  focus: z.union([z.object({ kind: z.literal("category"), category: z.string().max(60) }), z.object({ kind: z.literal("similar") })]),
  skip: z.array(z.string().max(200)).max(200).default([]),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please log in." }, { status: 401 });
  if (user.role === "viewer") return Response.json({ error: "Only Admins and Organizers can run research." }, { status: 403 });
  if (!autoResearchConfig().configured) return Response.json({ error: "Automatic research isn't set up." }, { status: 400 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request." }, { status: 400 });
  const { eventId, focus, skip } = parsed.data;

  const data = await loadPlanning(eventId);
  if (!data) return Response.json({ error: "Event not found." }, { status: 404 });
  const ctx = await researchContext(eventId);
  const { event: e, settings: s, req: r, signals, weights } = data;
  const budgetFirst = weights.budget >= 40 && weights.budget >= Math.max(weights.location, weights.preferences, weights.ratings, weights.suitability, weights.history);

  const prompt = buildResearchBrief({
    eventName: e.name,
    preferredDate: e.preferredDate,
    alternativeDates: e.alternativeDates,
    durationHours: e.durationHours,
    headcount: r.headcount,
    officeAddress: e.startAddress ?? s.officeAddress,
    officeLat: r.startLat,
    officeLng: r.startLng,
    radiusKm: r.radiusKm ?? s.defaultRadiusKm,
    preferredArea: e.preferredArea,
    taxiLimitAed: e.maxTaxiFareAed ?? s.taxiLimitOneWayAed,
    taxiStartFareAed: s.taxiStartFareAed,
    taxiPerKmAed: s.taxiPerKmAed,
    taxiMinFareAed: s.taxiMinFareAed,
    budgetPerPersonAed: r.budgetPerPersonAed,
    venueBudgetPerPersonAed: r.venueBudgetPerPersonAed,
    categories: e.activityCategories,
    mandatoryCategories: e.mandatoryCategories,
    instructions: [e.instructions, e.transportNotes].filter(Boolean).join(". ") || null,
    excludedVenues: e.allowRevisits ? [] : ctx.excluded.map((x) => x.name),
    alreadyConsidered: ctx.considered.map((x) => x.name),
    taxiRule: r.taxiRule,
    taxiRiders: r.taxiRiders,
    budgetFirst,
    tasteNotes: e.tasteNotes,
    liked: signals.filter((x) => x.kind === "like").map((x) => ({ name: x.name, descriptor: x.descriptor })),
    disliked: signals.filter((x) => x.kind === "dislike").map((x) => ({ name: x.name, descriptor: x.descriptor, reason: x.reason })),
    focus,
    count: "3–5",
    skip,
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIME_BUDGET_MS);
      send({ type: "progress", text: focus.kind === "similar" ? "Looking for places like the ones you liked…" : `Researching ${focus.category}…` });
      try {
        const state = await runResearch(prompt, ctrl.signal, (u) => {
          if (u.type === "search") send({ type: "progress", text: `Searching the web: ${u.query}` });
        });
        send({ type: "result", text: state.text, searches: state.searches.length, stopReason: state.stopReason });
        await audit(user.id, "auto_research_run", { type: "event", id: eventId }, { focus, searches: state.searches.length });
      } catch (err) {
        const aborted = ctrl.signal.aborted;
        send({
          type: "error",
          message: aborted ? "This search took too long and was stopped. Try again, or choose fewer activity types." : (err as Error).message,
        });
      } finally {
        clearTimeout(timer);
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
