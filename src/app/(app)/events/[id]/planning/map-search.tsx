"use client";

import { useMemo, useState, useTransition } from "react";
import { ExternalLink, Search } from "lucide-react";
import { addMapPlaces } from "@/app/actions/planning";
import { ACTIVITY_CATEGORIES } from "@/lib/defaults";
import { OVERPASS_ENDPOINTS, buildQuery, filtersFor, mergePlaces, parseElements, type OsmElement, type Place } from "@/lib/osm";
import { estimateTaxiFare, straightLineKm, type FareSettings } from "@/lib/calc/fare";
import { venueDedupeKey } from "@/lib/venues";
import { formatAed } from "@/lib/calc/money";
import { Badge, SourceBadge, cn } from "@/components/ui";

type Known = { name: string; key: string; externalId: string | null };

async function runQuery(query: string, signal: AbortSignal): Promise<OsmElement[]> {
  let lastError: unknown;
  for (const url of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), signal });
      if (!res.ok) throw new Error(`${res.status}`);
      const json = (await res.json()) as { elements?: OsmElement[] };
      return json.elements ?? [];
    } catch (e) {
      if (signal.aborted) throw e;
      lastError = e;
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
}) {
  const [cats, setCats] = useState<string[]>(defaultCategories.filter((c) => c !== "Other").length ? defaultCategories.filter((c) => c !== "Other") : ["Team building"]);
  const [radius, setRadius] = useState(radiusKm);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [onlyWithin, setOnlyWithin] = useState(true);
  const [result, setResult] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  const isKnown = (list: Known[], p: Place) => list.some((k) => k.externalId === `osm:${p.osmId}` || k.key === venueDedupeKey(p.name, p.area));

  const rows = useMemo(() => {
    if (!places || startLat == null || startLng == null) return [];
    return places
      .map((p) => {
        const km = straightLineKm(startLat, startLng, p.lat, p.lng);
        const est = estimateTaxiFare({ straightLineKm: km, waitMinutes: fare.defaultWaitMinutes, salikGates: fare.defaultSalikGates }, fare);
        return { p, km, est, excluded: isKnown(excluded, p), already: isKnown(considered, p) };
      })
      .filter((r) => !onlyWithin || r.est.band !== "over")
      .sort((a, b) => a.km - b.km);
  }, [places, startLat, startLng, fare, onlyWithin, excluded, considered]);

  async function search() {
    if (startLat == null || startLng == null) return;
    setError(null);
    setResult(null);
    setSelected(new Set());
    const filters = filtersFor(cats);
    if (!filters.length) return setError("Choose at least one activity type that can be searched on the map.");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120_000);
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
      const merged = mergePlaces(lists);
      setPlaces(merged);
      if (failed === filters.length) setError("The map service didn't respond. Please try again in a minute.");
      else if (failed) setError(`${failed} of ${filters.length} searches didn't respond; results may be incomplete.`);
    } finally {
      clearTimeout(timer);
      setProgress(null);
    }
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
          <Search size={16} aria-hidden /> {progress ? "Searching…" : "Search the map"}
        </button>
        {progress && <span className="text-sm text-muted" aria-live="polite">{progress}</span>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{error}</p>}
      {result && <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">{result}</p>}

      {places && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted">
              {rows.length} place{rows.length === 1 ? "" : "s"} {onlyWithin ? `within the ${formatAed(fare.taxiLimitOneWayAed, { decimals: 0 })} taxi limit` : "found"} · from OpenStreetMap
            </span>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={onlyWithin} onChange={(e) => setOnlyWithin(e.target.checked)} /> Only within the taxi limit
            </label>
          </div>
          {rows.length === 0 ? (
            <p className="text-sm text-muted">Nothing found. Try a bigger radius or other activity types — or use “Research with Claude” below.</p>
          ) : (
            <ul className="max-h-[32rem] divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {rows.map(({ p, km, est, excluded: ex, already }) => {
                const disabled = already || (ex && !allowRevisits);
                return (
                  <li key={p.osmId} className={cn("flex gap-3 p-3 text-sm", disabled && "opacity-60")}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.name}`}
                      className="mt-1"
                      disabled={disabled}
                      checked={selected.has(p.osmId)}
                      onChange={() => toggle(p.osmId)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{p.name}</span>
                        <Badge>{p.kind}</Badge>
                        {already && <Badge tone="info">Already added</Badge>}
                        {ex && <Badge tone="warn">Visited before</Badge>}
                      </div>
                      <div className="mt-0.5 text-muted">
                        {[p.cuisine, p.address].filter(Boolean).join(" · ") || "No address on the map"}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>{km.toFixed(1)} km · taxi ≈ {formatAed(est.fareAed)} <SourceBadge kind="estimate" /></span>
                        {p.phone ? <span>{p.phone}</span> : null}
                        {p.website ? <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Website</a> : null}
                        {!p.phone && !p.website && <span className="text-muted">No contact on the map</span>}
                        <a href={p.osmUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted hover:text-text">
                          Map <ExternalLink size={12} aria-hidden />
                        </a>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">Prices, group sizes and availability aren&apos;t on the map. They show as “Ask supplier” until you add them.</span>
            <button type="button" onClick={add} disabled={!selected.size || saving} className="btn-primary">
              {saving ? "Adding…" : `Add ${selected.size} to comparison`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
