import Link from "next/link";
import { ExternalLink, ThumbsDown, ThumbsUp, Trophy, X } from "lucide-react";
import type { PlanningData, PlanningOption } from "@/lib/planning";
import { DEFAULT_PLUS_PLUS_UPLIFT, researchContext } from "@/lib/planning";
import { buildResearchBrief } from "@/lib/research";
import { explain } from "@/lib/ranking";
import { PRIORITY_PRESETS, WEIGHT_LABELS } from "@/lib/defaults";
import { autoResearchConfig } from "@/lib/anthropic";
import { EVENT_STATUS_LABEL } from "@/lib/labels";
import { formatAed } from "@/lib/calc/money";
import { cancelPlannedEvent, moreLikeOption, removeOption, removeSignal, restoreOption, toggleShortlist } from "@/app/actions/planning";
import { Badge, Card, EmptyState, PageHeader, SourceBadge, cn, type SourceKind } from "@/components/ui";
import { MapSearch } from "./map-search";
import { AutoResearch, ResearchImport } from "./research-import";
import { LibraryAddForm, OptionEditForm, PrioritiesForm, RejectForm, RequirementsEditForm } from "./small-forms";

type Tab = "compare" | "research" | "requirements";

const priceKind = (src: string | null): SourceKind =>
  src === "website" ? "website" : src === "supplier_quote" || src === "manual" ? "verified" : src === "ai_estimate" ? "estimate" : "ask";

const ORIGIN: Record<string, string> = { osm: "OpenStreetMap", claude_import: "Claude research", library: "Venue library", manual: "Added by hand" };

function CheckChip({ label, c }: { label: string; c: "pass" | "fail" | "unknown" | "off" }) {
  if (c === "off") return <Badge tone="neutral">– {label} (not used)</Badge>;
  return <Badge tone={c === "pass" ? "good" : c === "fail" ? "bad" : "neutral"}>{c === "pass" ? "✓" : c === "fail" ? "✕" : "?"} {label}</Badge>;
}

const RULE_LABEL: Record<string, string> = { preference: "taxi limit is a preference", strict: "taxi limit is strict", ignore: "distance ignored" };

function presetKeyOf(w: unknown) {
  if (!w) return "company";
  const hit = Object.entries(PRIORITY_PRESETS).find(([, p]) => p.weights && JSON.stringify(p.weights) === JSON.stringify(w));
  return hit ? hit[0] : "custom";
}

function HiddenIds({ o }: { o: PlanningOption }) {
  return (
    <>
      <input type="hidden" name="id" value={o.c.id} />
      <input type="hidden" name="eventId" value={o.c.eventId} />
    </>
  );
}

function OptionDetails({ o, rank, editable, isTop }: { o: PlanningOption; rank: number; editable: boolean; isTop: boolean }) {
  const sources = [...new Set(o.facts.map((f) => f.sourceUrl).filter((u): u is string => !!u))];
  const contactSource = (field: string) => {
    const f = o.facts.find((x) => x.field === field);
    return f ? (f.source === "osm" ? "OpenStreetMap" : "website") : "entered";
  };
  return (
    <details id={`opt-${o.c.id}`} className={cn("group rounded-xl border bg-surface", isTop ? "border-accent" : "border-border")}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 p-4">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold", o.eligible ? "bg-accent-soft text-accent" : "bg-surface-2 text-muted")}>{o.eligible ? rank : "–"}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{o.v.name}</span>
            {isTop && <Badge tone="accent"><Trophy size={12} aria-hidden /> Best overall</Badge>}
            {o.c.shortlisted && <Badge tone="good">Shortlisted</Badge>}
          </span>
          <span className="block text-sm text-muted">{explain(o, rank)}</span>
        </span>
        <span className="text-right">
          <span className="block text-lg font-semibold tabular-nums">{Math.round(o.total)}</span>
          <span className="block text-xs text-muted">{Math.round(o.confidence * 100)}% known</span>
        </span>
      </summary>
      <div className="space-y-5 border-t border-border p-4">
        <div className="flex flex-wrap gap-2">
          <CheckChip label="Group size" c={o.checks.capacity} />
          <CheckChip label="Taxi limit" c={o.checks.taxi} />
          <CheckChip label="Radius" c={o.checks.radius} />
          <CheckChip label="Budget" c={o.checks.budget} />
          <CheckChip label="Not visited" c={o.checks.notVisited} />
          <CheckChip label="Must-haves" c={o.checks.mandatory} />
        </div>

        <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-xs text-muted">Venue price per person</div>
            {o.c.pricePerPersonAed != null ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="font-semibold">{formatAed(o.c.pricePerPersonAed)}{o.c.priceBasis === "plus_plus" ? " ++" : ""}</span>
                <SourceBadge kind={priceKind(o.c.priceSource)} />
              </div>
            ) : (
              <SourceBadge kind="ask" />
            )}
            {o.c.priceBasis === "plus_plus" && o.venuePerPersonAed != null && <div className="text-xs text-muted">{formatAed(o.venuePerPersonAed)} with {o.c.priceUpliftPercent ?? DEFAULT_PLUS_PLUS_UPLIFT}% charges</div>}
            {o.c.priceSourceUrl && <a href={o.c.priceSourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline">Price source</a>}
          </div>
          <div>
            <div className="text-xs text-muted">Taxi, one way</div>
            {o.fareAed != null ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="font-semibold">{formatAed(o.fareAed)}</span>
                <SourceBadge kind={o.fareIsOverride ? "verified" : "estimate"} />
              </div>
            ) : (
              <span className="text-muted">Unknown location</span>
            )}
            {o.distanceKm != null && <div className="text-xs text-muted">{o.distanceKm} km straight · ~{o.travelMinutes} min</div>}
          </div>
          <div>
            <div className="text-xs text-muted">Total per person (incl. taxis)</div>
            {o.costPerPersonAed != null ? <span className="font-semibold">{formatAed(o.costPerPersonAed)}</span> : <span className="text-muted">Needs a price</span>}
            {o.totalCostAed != null && <div className="text-xs text-muted">{formatAed(o.totalCostAed)} for the group</div>}
          </div>
          <div>
            <div className="text-xs text-muted">Group size</div>
            {o.v.capacityMax != null || o.v.capacityMin != null ? <span className="font-semibold">{o.v.capacityMin ?? "?"}–{o.v.capacityMax ?? "?"}</span> : <SourceBadge kind="ask" />}
          </div>
        </div>

        <div className="grid gap-4 text-sm lg:grid-cols-3">
          {o.failures.length > 0 && (
            <div>
              <div className="mb-1 font-medium text-bad">Doesn&apos;t meet</div>
              <ul className="list-disc space-y-1 pl-5">{o.failures.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          {o.pros.length > 0 && (
            <div>
              <div className="mb-1 font-medium text-good">Advantages</div>
              <ul className="list-disc space-y-1 pl-5">{o.pros.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          {o.cons.length > 0 && (
            <div>
              <div className="mb-1 font-medium">Disadvantages</div>
              <ul className="list-disc space-y-1 pl-5">{o.cons.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          {o.concerns.length > 0 && (
            <div>
              <div className="mb-1 font-medium text-warn">To confirm</div>
              <ul className="list-disc space-y-1 pl-5">{o.concerns.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 text-xs font-medium text-muted">Score breakdown</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(WEIGHT_LABELS) as (keyof typeof WEIGHT_LABELS)[]).map((k) => (
              <div key={k} className="text-xs">
                <div className="flex justify-between"><span>{WEIGHT_LABELS[k]}</span><span className="tabular-nums">{o.scores[k]}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${o.scores[k]}%` }} /></div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted">Contact</div>
            {o.v.phone ? <div><a href={`tel:${o.v.phone}`} className="text-accent">{o.v.phone}</a> <span className="text-xs text-muted">({contactSource("phone")})</span></div> : <div>Phone <SourceBadge kind="ask" /></div>}
            {o.v.email ? <div><a href={`mailto:${o.v.email}`} className="text-accent">{o.v.email}</a> <span className="text-xs text-muted">({contactSource("email")})</span></div> : <div>Email <SourceBadge kind="ask" /></div>}
            {o.v.website ? <div><a href={o.v.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent">Website / booking <ExternalLink size={12} aria-hidden /></a></div> : null}
            {o.v.address && <div className="text-muted">{o.v.address}</div>}
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted">Found via {ORIGIN[o.c.origin] ?? o.c.origin}</div>
            {o.c.packageDetails && <div>Includes: {o.c.packageDetails}</div>}
            {o.c.notes && <div className="whitespace-pre-line text-muted">{o.c.notes}</div>}
            {sources.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {sources.slice(0, 5).map((u) => (
                  <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
                    {(() => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } })()} <ExternalLink size={10} aria-hidden />
                  </a>
                ))}
              </div>
            )}
            <Link href={`/venues/${o.v.id}`} className="text-xs text-muted hover:text-text">Open in venue library →</Link>
          </div>
        </div>

        {editable && (
          <div className="space-y-4 border-t border-border pt-4">
            <div className="flex flex-wrap gap-2">
              <form action={toggleShortlist}>
                <HiddenIds o={o} />
                <button className={o.c.shortlisted ? "btn-secondary" : "btn-primary"}>{o.c.shortlisted ? "Remove from shortlist" : "Add to shortlist"}</button>
              </form>
              <form action={moreLikeOption}>
                <HiddenIds o={o} />
                <button className="btn-secondary"><ThumbsUp size={14} aria-hidden /> More like this</button>
              </form>
              <form action={removeOption}>
                <HiddenIds o={o} />
                <button className="btn-ghost">Remove from comparison</button>
              </form>
            </div>
            <RejectForm id={o.c.id} eventId={o.c.eventId} />
            <details className="rounded-lg bg-surface-2 p-3">
              <summary className="cursor-pointer text-sm font-medium">Add or correct details (price, taxi fare, group size, location)</summary>
              <div className="mt-3">
                <OptionEditForm
                  defaultUplift={DEFAULT_PLUS_PLUS_UPLIFT}
                  v={{
                    id: o.c.id,
                    eventId: o.c.eventId,
                    pricePerPersonAed: o.c.pricePerPersonAed,
                    priceBasis: o.c.priceBasis,
                    priceUpliftPercent: o.c.priceUpliftPercent,
                    priceSource: o.c.priceSource,
                    priceSourceUrl: o.c.priceSourceUrl,
                    packageDetails: o.c.packageDetails,
                    fareOverrideAed: o.c.fareOverrideAed,
                    capacityMin: o.v.capacityMin,
                    capacityMax: o.v.capacityMax,
                    lat: o.v.lat,
                    lng: o.v.lng,
                    categories: o.v.categories,
                    notes: o.c.notes,
                  }}
                />
              </div>
            </details>
          </div>
        )}
      </div>
    </details>
  );
}

function TasteChip({ id, eventId, label, hint }: { id: string; eventId: string; label: string; hint: string | null }) {
  return (
    <form action={removeSignal} className="inline-flex">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="eventId" value={eventId} />
      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 py-0.5 pr-1 pl-2.5 text-xs" title={hint ?? undefined}>
        {label}
        <button className="rounded-full p-0.5 hover:bg-border" aria-label={`Forget ${label}`}><X size={12} aria-hidden /></button>
      </span>
    </form>
  );
}

export function PlanningWorkspace({ data, tab, editable, created, more = false }: { data: PlanningData; tab: Tab; editable: boolean; created: boolean; more?: boolean }) {
  const { event: e, settings: s, req, options, rejected, weights } = data;
  const presetKey = presetKeyOf(e.rankingWeights);
  const presetLabel = presetKey === "custom" ? "Custom priorities" : PRIORITY_PRESETS[presetKey].label;
  const eligible = options.filter((o) => o.eligible);
  const notEligible = options.filter((o) => !o.eligible);
  const top = eligible[0];
  const shortlisted = options.filter((o) => o.c.shortlisted).length;
  const tabs: [Tab, string][] = [["compare", `Comparison (${options.length})`], ["research", "Research"], ["requirements", "Requirements"]];
  const venueBudgetPp = req.venueBudgetPerPersonAed;

  return (
    <>
      <Link href="/events" className="text-sm text-muted hover:text-text">← Events</Link>
      {created && <p role="status" className="mt-3 rounded-lg bg-good-soft px-3 py-2 text-sm text-good">Event created. Next: find options with the research tools below.</p>}
      <PageHeader
        title={e.name}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone="accent">{EVENT_STATUS_LABEL[e.status]}</Badge>
            <span>
              {req.headcount} people · {formatAed(req.budgetPerPersonAed, { decimals: 0 })} pp all-in ·{" "}
              {req.taxiRule === "ignore" ? "distance ignored" : `taxi ≤ ${formatAed(e.maxTaxiFareAed ?? s.taxiLimitOneWayAed, { decimals: 0 })} (${req.taxiRule === "strict" ? "strict" : "preference"}) · ${req.radiusKm} km`}
            </span>
            {e.preferredDate && <span>· {e.preferredDate}</span>}
          </span>
        }
        actions={
          editable && (
            <form action={cancelPlannedEvent}>
              <input type="hidden" name="id" value={e.id} />
              <button className="btn-ghost text-sm">Cancel event</button>
            </form>
          )
        }
      />

      <nav aria-label="Event sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map(([k, label]) => (
          <Link key={k} href={`/events/${e.id}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={cn("border-b-2 px-4 py-2 text-sm whitespace-nowrap", tab === k ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-text")}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "compare" && (
        <div className="space-y-4">
          {/* Uncontrolled on purpose: it stays open after saving, so the confirmation is visible. */}
          <details className="rounded-xl border border-border bg-surface">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <span className="font-semibold">Priorities</span>
              <span className="text-muted">
                {presetLabel} · {RULE_LABEL[req.taxiRule ?? "preference"]} · {req.taxiRiders ?? req.headcount} of {req.headcount} claim taxis{" "}
                <span className="text-accent">Change</span>
              </span>
            </summary>
            <div className="border-t border-border p-4">
              {editable ? (
                <PrioritiesForm eventId={e.id} current={weights} presetKey={presetKey} taxiRule={req.taxiRule ?? "preference"} taxiRiders={req.taxiRiders ?? req.headcount} headcount={req.headcount} />
              ) : (
                <p className="text-sm text-muted">Only Admins and Organizers can change priorities.</p>
              )}
            </div>
          </details>
          {options.length === 0 ? (
            <EmptyState title="No options yet" action={<Link href={`/events/${e.id}?tab=research`} className="btn-primary">Start research</Link>}>
              Find venues with the map search or Claude research, or add venues from the library.
            </EmptyState>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <Card>
                  <div className="text-xs text-muted">Meet all known requirements</div>
                  <div className="text-2xl font-semibold">{eligible.length} <span className="text-sm font-normal text-muted">of {options.length}</span></div>
                </Card>
                <Card>
                  <div className="text-xs text-muted">Best overall</div>
                  <div className="font-semibold">{top ? <a href={`#opt-${top.c.id}`} className="text-accent hover:underline">{top.v.name}</a> : "—"}</div>
                  {top && <div className="text-xs text-muted">{Math.round(top.total)}/100{top.costPerPersonAed != null ? ` · ${formatAed(top.costPerPersonAed, { decimals: 0 })} pp` : ""}</div>}
                </Card>
                <Card>
                  <div className="text-xs text-muted">Shortlisted for the team poll</div>
                  <div className="text-2xl font-semibold">{shortlisted}</div>
                </Card>
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface lg:block">
                <table className="table-basic">
                  <thead>
                    <tr><th>#</th><th>Option</th><th className="text-right">Score</th><th className="text-right">Per person</th><th className="text-right">Taxi</th><th>Group</th><th>Checks</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {options.map((o, i) => (
                      <tr key={o.c.id} className={cn(!o.eligible && "opacity-60")}>
                        <td className="tabular-nums">{o.eligible ? i + 1 : "–"}</td>
                        <td><a href={`#opt-${o.c.id}`} className="font-medium text-accent hover:underline">{o.v.name}</a><div className="text-xs text-muted">{o.v.type ?? ""}</div></td>
                        <td className="text-right font-semibold tabular-nums">{Math.round(o.total)}<div className="text-xs font-normal text-muted">{Math.round(o.confidence * 100)}% known</div></td>
                        <td className="text-right whitespace-nowrap">{o.costPerPersonAed != null ? <>{formatAed(o.costPerPersonAed, { decimals: 0 })}<div><SourceBadge kind={priceKind(o.c.priceSource)} /></div></> : <SourceBadge kind="ask" />}</td>
                        <td className="text-right whitespace-nowrap">{o.fareAed != null ? <>{formatAed(o.fareAed, { decimals: 0 })}<div className="text-xs text-muted">{o.distanceKm != null ? `${o.distanceKm} km` : "checked"}</div></> : "—"}</td>
                        <td>{o.v.capacityMax != null ? `≤ ${o.v.capacityMax}` : <SourceBadge kind="ask" />}</td>
                        <td>{o.eligible ? (Object.values(o.checks).includes("unknown") ? <Badge tone="warn">To confirm</Badge> : <Badge tone="good">All met</Badge>) : <Badge tone="bad">Fails</Badge>}</td>
                        <td>{o.c.shortlisted ? <Badge tone="good">Shortlisted</Badge> : <span className="text-muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3">
                {eligible.map((o, i) => <OptionDetails key={o.c.id} o={o} rank={i + 1} editable={editable} isTop={i === 0} />)}
              </div>
              {notEligible.length > 0 && (
                <div className="space-y-3">
                  <h2 className="pt-2 text-sm font-semibold text-muted">Doesn&apos;t meet the requirements ({notEligible.length})</h2>
                  {notEligible.map((o, i) => <OptionDetails key={o.c.id} o={o} rank={eligible.length + i + 1} editable={editable} isTop={false} />)}
                </div>
              )}
              {rejected.length > 0 && (
                <Card title={`Rejected (${rejected.length})`}>
                  <ul className="divide-y divide-border text-sm">
                    {rejected.map((r) => (
                      <li key={r.c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span><span className="font-medium">{r.v.name}</span> <span className="text-muted">— {r.c.excludedReason}</span></span>
                        {editable && (
                          <form action={restoreOption}>
                            <input type="hidden" name="id" value={r.c.id} />
                            <input type="hidden" name="eventId" value={r.c.eventId} />
                            <button className="btn-ghost text-sm">Restore</button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              <p className="text-xs text-muted">
                Scores use the weights in Settings. Taxi fares and travel times are estimates from straight-line distance unless a checked fare is entered.
                Unknown details score neutral and lower the “% known”.
              </p>
            </>
          )}
        </div>
      )}

      {tab === "research" && <ResearchTab data={data} editable={editable} venueBudgetPp={venueBudgetPp} more={more} />}

      {tab === "requirements" && (
        <Card>
          <RequirementsEditForm
            id={e.id}
            canEdit={editable}
            fare={s}
            d={{
              quarter: e.quarter ?? "Q1",
              year: e.year ?? new Date().getFullYear(),
              name: e.name,
              preferredDate: e.preferredDate ?? "",
              alt1: e.alternativeDates[0] ?? "",
              alt2: e.alternativeDates[1] ?? "",
              durationHours: e.durationHours,
              headcount: req.headcount,
              startAddress: e.startAddress ?? s.officeAddress,
              startLat: e.startLat ?? s.officeLat,
              startLng: e.startLng ?? s.officeLng,
              preferredArea: e.preferredArea ?? "",
              radiusKm: req.radiusKm ?? s.defaultRadiusKm,
              maxTaxiFareAed: e.maxTaxiFareAed ?? s.taxiLimitOneWayAed,
              transportNotes: e.transportNotes ?? "",
              budgetPerPersonUsd: e.budgetPerPersonUsd ?? s.budgetPerPersonUsd,
              minBudgetPerPersonUsd: e.minBudgetPerPersonUsd,
              totalBudgetUsd: e.totalBudgetUsd,
              budgetIncludes: e.budgetIncludes,
              activityCategories: e.activityCategories,
              mandatoryCategories: e.mandatoryCategories,
              instructions: e.instructions ?? "",
              allowRevisits: e.allowRevisits,
              taxiRule: e.taxiRule,
              taxiRiders: e.taxiRiders,
              tasteNotes: e.tasteNotes ?? "",
            }}
          />
        </Card>
      )}
    </>
  );
}


async function ResearchTab({ data, editable, venueBudgetPp, more }: { data: PlanningData; editable: boolean; venueBudgetPp: number; more: boolean }) {
  const { event: e, settings: s, req, signals, weights } = data;
  const liked = signals.filter((x) => x.kind === "like");
  const disliked = signals.filter((x) => x.kind === "dislike");
  const auto = autoResearchConfig();
  const budgetFirst = weights.budget >= 40 && weights.budget >= Math.max(weights.location, weights.preferences, weights.ratings, weights.suitability, weights.history);
  const ctx = await researchContext(e.id);
  if (!editable) return <p className="text-sm text-muted">Only Admins and Organizers can run research.</p>;
  const brief = buildResearchBrief({
    eventName: e.name,
    preferredDate: e.preferredDate,
    alternativeDates: e.alternativeDates,
    durationHours: e.durationHours,
    headcount: req.headcount,
    officeAddress: e.startAddress ?? s.officeAddress,
    officeLat: req.startLat,
    officeLng: req.startLng,
    radiusKm: req.radiusKm ?? s.defaultRadiusKm,
    preferredArea: e.preferredArea,
    taxiLimitAed: e.maxTaxiFareAed ?? s.taxiLimitOneWayAed,
    taxiStartFareAed: s.taxiStartFareAed,
    taxiPerKmAed: s.taxiPerKmAed,
    taxiMinFareAed: s.taxiMinFareAed,
    budgetPerPersonAed: req.budgetPerPersonAed,
    venueBudgetPerPersonAed: venueBudgetPp,
    categories: e.activityCategories,
    mandatoryCategories: e.mandatoryCategories,
    instructions: [e.instructions, e.transportNotes].filter(Boolean).join(". ") || null,
    excludedVenues: e.allowRevisits ? [] : ctx.excluded.map((x) => x.name),
    alreadyConsidered: ctx.considered.map((x) => x.name),
    taxiRule: req.taxiRule,
    taxiRiders: req.taxiRiders,
    budgetFirst,
    tasteNotes: e.tasteNotes,
    liked: liked.map((x) => ({ name: x.name, descriptor: x.descriptor })),
    disliked: disliked.map((x) => ({ name: x.name, descriptor: x.descriptor, reason: x.reason })),
  });
  const known = (l: { name: string; key: string; externalId: string | null }[]) => l.map((x) => ({ name: x.name, key: x.key, externalId: x.externalId }));
  return (
    <div className="space-y-4">
      {(liked.length > 0 || disliked.length > 0) && (
        <Card title="Your taste so far">
          <div className="space-y-2 text-sm">
            {liked.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-good"><ThumbsUp size={14} aria-hidden /> More like:</span>
                {liked.map((x) => <TasteChip key={x.id} id={x.id} eventId={e.id} label={x.name} hint={x.descriptor} />)}
              </div>
            )}
            {disliked.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-muted"><ThumbsDown size={14} aria-hidden /> Not for us:</span>
                {disliked.map((x) => <TasteChip key={x.id} id={x.id} eventId={e.id} label={x.name} hint={x.reason ?? x.descriptor} />)}
              </div>
            )}
            <p className="text-xs text-muted">Research avoids places like the ones you skipped and looks for more like the ones you liked. The comparison also scores them this way.</p>
          </div>
        </Card>
      )}
      {auto.configured ? (
        <Card title="Find suggestions with Claude (automatic)">
          <AutoResearch eventId={e.id} categories={e.activityCategories} tasteNotes={e.tasteNotes ?? ""} likedCount={liked.length} startWithSimilar={more} />
        </Card>
      ) : (
        <Card title="One-click research with Claude">
          <p className="text-sm text-muted">
            Not switched on yet. When an Anthropic API key is added in Netlify (environment variable <code>ANTHROPIC_API_KEY</code>), Claude can research and
            regenerate tailored suggestions here with one click. Until then, use “Research with Claude” below (copy and paste).
          </p>
        </Card>
      )}
      <Card title="Search the map (free)">
        <p className="mb-4 text-sm text-muted">Finds real places around the starting point on OpenStreetMap, with the estimated taxi fare for each. Pick the promising ones to compare.</p>
        <MapSearch
          eventId={e.id}
          startLat={req.startLat}
          startLng={req.startLng}
          radiusKm={req.radiusKm ?? s.defaultRadiusKm}
          defaultCategories={e.activityCategories}
          fare={{ ...s, taxiLimitOneWayAed: e.maxTaxiFareAed ?? s.taxiLimitOneWayAed }}
          excluded={known(ctx.excluded)}
          considered={known(ctx.considered)}
          allowRevisits={e.allowRevisits}
          taxiRule={req.taxiRule ?? "preference"}
          liked={liked.map((x) => ({ name: x.name, descriptor: x.descriptor }))}
          disliked={disliked.map((x) => ({ name: x.name, descriptor: x.descriptor }))}
        />
      </Card>
      <Card title={auto.configured ? "Research with Claude (copy and paste)" : "Research with Claude (web research, prices and packages)"}>
        <ResearchImport eventId={e.id} brief={brief} />
      </Card>
      <Card title="Add a venue you already know">
        <LibraryAddForm eventId={e.id} options={ctx.library} />
        <p className="mt-2 text-xs text-muted">Not in the library yet? <Link href="/venues/new" className="text-accent hover:underline">Add it to the venue library</Link> first.</p>
      </Card>
    </div>
  );
}
