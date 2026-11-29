"use client";

import { useMemo, useState, useTransition } from "react";
import { ExternalLink, Search, ThumbsDown, ThumbsUp } from "lucide-react";
import { addMapPlaces, addSignal } from "@/app/actions/planning";
import { ACTIVITY_CATEGORIES } from "@/lib/defaults";
import { OVERPASS_ENDPOINTS, buildQuery, descriptorOf, filterForKind, filtersFor, mergePlaces, parseElements, type OsmElement, type Place } from "@/lib/osm";
import { estimateTaxiFare, straightLineKm, type FareSettings } from "@/lib/calc/fare";
import { similarKind, type Taste, type TaxiRule } from "@/lib/ranking";
import { venueDedupeKey } from "@/lib/venues";
import { formatAed } from "@/lib/calc/money";
import { Badge, SourceBadge, cn } from "@/components/ui";

type Known = { name: string; key: string; externalId: string | null };

/** Each map server gets 25 s; a server that hangs doesn't hold up the fallback. */
const PER_SERVER_MS = 25_000;

async function runQuery(query: string, signal: AbortSignal): Promise<OsmElement[]> {
  let lastError: unknown;
  // Each server once, then one more round: public map servers are sometimes briefly overloaded.
  for (const url of [...OVERPASS_ENDPOINTS, ...OVERPASS_ENDPOINTS]) {
    if (signal.aborted) break;
    const local = new AbortController();
    const stop = () => local.abort();
    signal.addEventListener("abort", stop);
    const timer = setTimeout(stop, PER_SERVER_MS);
    try {
      const res = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), signal: local.signal });
      if (!res.ok) throw new Error(`${res.status}`);
      const json = (await res.json()) as { elements?: OsmElement[] };
      return json.elements ?? [];
    } catch (e) {
      if (signal.aborted) throw e;
      lastError = e;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
  }
  throw lastError;
}

export function MapSearch({
  eventId,
  startLat,
  startLng,
  radiusKm,
  defaultCategories,
  fare,
  excluded,
  considered,
  allowRevisits,
  taxiRule,
  liked: likedIn,
  disliked: dislikedIn,
}: {
  eventId: string;
  startLat: number | null;
  startLng: number | null;
  radiusKm: number;
  defaultCategories: string[];
  fare: FareSettings & { defaultWaitMinutes: number; defaultSalikGates: number };
  excluded: Known[];
  considered: Known[];
  allowRevisits: boolean;
  taxiRule: TaxiRule;
  liked: Taste[];
  disliked: Taste[];
}) {
  const [cats, setCats] = useState<string[]>(defaultCategories.filter((c) => c !== "Other").length ? defaultCategories.filter((c) => c !== "Other") : ["Team building"]);
  const [radius, setRadius] = useState(radiusKm);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [similarTo, setSimilarTo] = useState<Record<string, string>>({}); // osmId → liked place name
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [onlyWithin, setOnlyWithin] = useState(taxiRule === "strict");
  const [sort, setSort] = useState<"match" | "near">("match");
  const [liked, setLiked] = useState<Taste[]>(likedIn);
  const [disliked, setDisliked] = useState<Taste[]>(dislikedIn);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  const isKnown = (list: Known[], p: Place) => list.some((k) => k.externalId === `osm:${p.osmId}` || k.key === venueDedupeKey(p.name, p.area));

  const rows = useMemo(() => {
    if (!places || startLat == null || startLng == null) return [];
    return places
      .filter((p) => !hidden.has(p.osmId))
      .map((p) => {
        const km = straightLineKm(startLat, startLng, p.lat, p.lng);
        const est = estimateTaxiFare({ straightLineKm: km, waitMinutes: fare.defaultWaitMinutes, salikGates: fare.defaultSalikGates }, fare);
        const d = descriptorOf(p);
        const likeMatch = liked.find((t) => t.name !== p.name && similarKind(t.descriptor, d));
        const dislikeMatch = disliked.find((t) => similarKind(t.descriptor, d));
        // "Best match": like what you liked, matches the event's activity types, has contact details.
        const match =
          (similarTo[p.osmId] ? 4 : 0) + (likeMatch ? 3 : 0) - (dislikeMatch ? 5 : 0) + p.categories.filter((c) => cats.includes(c)).length + (p.website ? 1 : 0) + (p.phone ? 1 : 0);
        return { p, km, est, d, likeMatch, dislikeMatch, match, excluded: isKnown(excluded, p), already: isKnown(considered, p) };
      })
      .filter((r) => !onlyWithin || r.est.band !== "over")
      .sort((a, b) => (sort === "match" ? b.match - a.match || a.km - b.km : a.km - b.km));
  }, [places, startLat, startLng, fare, onlyWithin, excluded, considered, sort, liked, disliked, hidden, similarTo, cats]);

  async function search() {
    if (startLat == null || startLng == null) return;
    setError(null);
    setResult(null);
    setSelected(new Set());
    setSimilarTo({});
    const filters = filtersFor(cats);
    if (!filters.length) return setError("Choose at least one activity type that can be searched on the map.");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 180_000);
    const lists: Place[][] = [];
    let failed = 0;
    try {
      for (const [i, f] of filters.entries()) {
        setProgress(`Searching ${f.filter.label.toLowerCase()}s… (${i + 1} of ${filters.length})`);
        try {
          const els = await runQuery(buildQuery(f.filter, startLat, startLng, radius), ctrl.signal);
          lists.push(parseElements(els, f.filter, f.categories));
        } catch {
          if (ctrl.signal.aborted) break;
          failed++;
        }
      }
      setPlaces(mergePlaces(lists));
      if (failed === filters.length) setError("The map service didn't respond. Please try again in a minute.");
      else if (failed) setError(`${failed} of ${filters.length} searches didn't respond; results may be incomplete.`);
    } finally {
      clearTimeout(timer);
      setProgress(null);
    }
  }

  /** "More like this": remember it, then look for the same kind of place (same cuisine) a bit further out. */
  async function moreLike(p: Place) {
    if (startLat == null || startLng == null) return;
    const d = descriptorOf(p);
    setLiked((l) => [...l.filter((t) => t.name !== p.name), { name: p.name, descriptor: d }]);
    void addSignal({ eventId, kind: "like", name: p.name, descriptor: d, externalId: `osm:${p.osmId}` });
    const f = filterForKind(p.kind);
    if (!f) return;
    // A restaurant without a listed cuisine gives the map nothing to match on.
    if (f.value === "restaurant" && !p.cuisine) {
      setResult(`Saved — ${p.name} is now a “More like this” example. The map doesn't say what kind of restaurant it is, so use “Find suggestions with Claude” to find similar places.`);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 100_000);
    setProgress(`Looking for more places like ${p.name}…`);
    setError(null);
    try {
      const els = await runQuery(buildQuery(f, startLat, startLng, Math.min(radius * 1.5, 25), 80, p.cuisine), ctrl.signal);
      const found = parseElements(els, f, p.categories).filter((x) => x.osmId !== p.osmId);
      const fresh = found.filter((x) => !(places ?? []).some((y) => y.osmId === x.osmId));
      setPlaces((prev) => mergePlaces([prev ?? [], found]));
      setSimilarTo((m) => ({ ...m, ...Object.fromEntries(found.map((x) => [x.osmId, p.name])) }));
      setSort("match");
      setResult(fresh.length ? `Found ${fresh.length} more place${fresh.length === 1 ? "" : "s"} like ${p.name}, shown at the top.` : `No other places like ${p.name} on the map nearby. Try “Research with Claude” for more ideas.`);
    } catch {
      setError("The map service didn't respond. Please try again.");
    } finally {
      clearTimeout(timer);
      setProgress(null);
    }
  }

  function notForUs(p: Place) {
    const d = descriptorOf(p);
    setHidden((h) => new Set(h).add(p.osmId));
    setSelected((s) => {
      const n = new Set(s);
      n.delete(p.osmId);
      return n;
    });
    setDisliked((l) => [...l, { name: p.name, descriptor: d }]);
    void addSignal({ eventId, kind: "dislike", name: p.name, descriptor: d, externalId: `osm:${p.osmId}` });
  }

  function toggle(id: string) {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id);
    else if (s.size < 60) s.add(id);
    setSelected(s);
  }

  function add() {
    const chosen = rows.filter((r) => selected.has(r.p.osmId)).map((r) => r.p);
    startSave(async () => {
      const r = await addMapPlaces(eventId, chosen);
      if (r.error) setError(r.error);
      else {
        setResult(`Added ${r.added} option${r.added === 1 ? "" : "s"} to the comparison${r.skipped ? ` (${r.skipped} already there)` : ""}.`);
        setSelected(new Set());
      }
    });
  }

  if (startLat == null || startLng == null) {
    return <p className="text-sm text-warn">The starting point has no map location. Pin the office in Settings, then edit this event&apos;s requirements.</p>;
  }

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="label">Activity types to search</legend>
        <div className="flex flex-wrap gap-2">
          {ACTIVITY_CATEGORIES.filter((c) => c !== "Other").map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
              <input type="checkbox" className="sr-only" checked={cats.includes(c)} onChange={(e) => setCats(e.target.checked ? [...cats, c] : cats.filter((x) => x !== c))} />
              {c}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="ms-radius" className="label">Radius (km)</label>
          <input id="ms-radius" type="number" min={0.5} max={25} step={0.5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="input w-28" />
        </div>
        <button type="button" onClick={search} disabled={!!progress || !cats.length} className="btn-primary">
          <Search size={16} aria-hidden /> {progress ? "Searching…" : places ? "Search again" : "Search the map"}
        </button>
        {progress && <span className="text-sm text-muted" aria-live="polite">{progress}</span>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{error}</p>}
      {result && <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">{result}</p>}

      {places && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted">{rows.length} place{rows.length === 1 ? "" : "s"} · from OpenStreetMap</span>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="ms-sort" className="sr-only">Sort</label>
              <select id="ms-sort" value={sort} onChange={(e) => setSort(e.target.value as "match" | "near")} className="input w-auto py-1">
                <option value="match">Best match first</option>
                <option value="near">Nearest first</option>
              </select>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={onlyWithin} onChange={(e) => setOnlyWithin(e.target.checked)} /> Only within the {formatAed(fare.taxiLimitOneWayAed, { decimals: 0 })} taxi limit
              </label>
            </div>
          </div>
          {rows.length === 0 ? (
            <p className="text-sm text-muted">Nothing found. Try a bigger radius or other activity types — or use “Research with Claude” below.</p>
          ) : (
            <ul className="max-h-[36rem] divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {rows.map(({ p, km, est, excluded: ex, already, likeMatch, dislikeMatch }) => {
                const disabled = already || (ex && !allowRevisits);
                return (
                  <li key={p.osmId} className={cn("flex gap-3 p-3 text-sm", disabled && "opacity-60", similarTo[p.osmId] && "bg-accent-soft/40")}>
                    <input type="checkbox" aria-label={`Select ${p.name}`} className="mt-1" disabled={disabled} checked={selected.has(p.osmId)} onChange={() => toggle(p.osmId)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{p.name}</span>
                        <Badge>{p.cuisine ? `${p.kind} · ${p.cuisine}` : p.kind}</Badge>
                        {similarTo[p.osmId] && <Badge tone="accent">Like {similarTo[p.osmId]}</Badge>}
                        {!similarTo[p.osmId] && likeMatch && <Badge tone="good">Like {likeMatch.name}</Badge>}
                        {dislikeMatch && <Badge tone="neutral">Similar to one you skipped</Badge>}
                        {already && <Badge tone="info">Already added</Badge>}
                        {ex && <Badge tone="warn">Visited before</Badge>}
                      </div>
                      <div className="mt-0.5 text-muted">{p.address || "No address on the map"}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          {km.toFixed(1)} km{taxiRule !== "ignore" && <> · taxi ≈ {formatAed(est.fareAed)} <SourceBadge kind="estimate" /></>}
                        </span>
                        {p.phone ? <span>{p.phone}</span> : null}
                        {p.website ? <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Website</a> : null}
                        {!p.phone && !p.website && <span className="text-muted">No contact on the map</span>}
                        <a href={p.osmUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted hover:text-text">
                          Map <ExternalLink size={12} aria-hidden />
                        </a>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <button type="button" onClick={() => moreLike(p)} disabled={!!progress} className="btn-ghost px-2 py-1 text-xs">
                          <ThumbsUp size={14} aria-hidden /> More like this
                        </button>
                        <button type="button" onClick={() => notForUs(p)} className="btn-ghost px-2 py-1 text-xs">
                          <ThumbsDown size={14} aria-hidden /> Not for us
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">The map has no prices or group sizes; they show “Ask supplier” until added. For priced, tailored ideas use “Research with Claude”.</span>
            <button type="button" onClick={add} disabled={!selected.size || saving} className="btn-primary">
              {saving ? "Adding…" : `Add ${selected.size} to comparison`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
