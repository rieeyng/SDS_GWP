"use client";

import { useEffect, useRef } from "react";
import { useState } from "react";
import { addFromLibrary, rejectOption, setPriorities, updateOption, updateRequirements } from "@/app/actions/planning";
import { useFormAction } from "@/components/use-form-action";
import { FormMessage } from "@/components/ui";
import { ACTIVITY_CATEGORIES, PRIORITY_PRESETS, WEIGHT_LABELS } from "@/lib/defaults";
import type { RankingWeights } from "@/lib/db/schema";
import { cn } from "@/components/ui";
import { RequirementsFields, type FareModel, type RequirementDefaults } from "../../plan/requirements-fields";

export function RequirementsEditForm({ id, d, fare, canEdit }: { id: string; d: RequirementDefaults; fare: FareModel; canEdit: boolean }) {
  const { state, pending, onSubmit } = useFormAction(updateRequirements);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <fieldset disabled={!canEdit} className="space-y-4">
        <RequirementsFields d={d} fare={fare} step="all" />
      </fieldset>
      <FormMessage state={state} />
      {canEdit && <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save requirements"}</button>}
    </form>
  );
}

export function LibraryAddForm({ eventId, options }: { eventId: string; options: { id: string; name: string; area: string | null; excluded: boolean }[] }) {
  const { state, pending, onSubmit } = useFormAction(addFromLibrary);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
      <input type="hidden" name="eventId" value={eventId} />
      <div className="min-w-0 flex-1 sm:min-w-64">
        <label htmlFor="lib-venue" className="label">Venue from the library</label>
        <select id="lib-venue" name="venueId" defaultValue="" className="input" required>
          <option value="" disabled>Choose a venue</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>{o.name}{o.area ? ` (${o.area})` : ""}{o.excluded ? " — visited before" : ""}</option>
          ))}
        </select>
      </div>
      <button className="btn-secondary" disabled={pending}>{pending ? "Adding…" : "Add to comparison"}</button>
      <div className="sm:basis-full"><FormMessage state={state} /></div>
    </form>
  );
}

export type OptionEditValues = {
  id: string;
  eventId: string;
  pricePerPersonAed: number | null;
  priceBasis: "net" | "plus_plus";
  priceUpliftPercent: number | null;
  priceSource: string | null;
  priceSourceUrl: string | null;
  packageDetails: string | null;
  fareOverrideAed: number | null;
  capacityMin: number | null;
  capacityMax: number | null;
  lat: number | null;
  lng: number | null;
  categories: string[];
  notes: string | null;
};

export function OptionEditForm({ v, defaultUplift }: { v: OptionEditValues; defaultUplift: number }) {
  const { state, pending, onSubmit } = useFormAction(updateOption);
  const n = (x: number | null) => (x == null ? "" : x);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="id" value={v.id} />
      <input type="hidden" name="eventId" value={v.eventId} />
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className="label" htmlFor={`p-${v.id}`}>Price per person (AED)</label>
          <input id={`p-${v.id}`} name="pricePerPersonAed" type="number" step="any" min={0} defaultValue={n(v.pricePerPersonAed)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`pb-${v.id}`}>Quoted</label>
          <select id={`pb-${v.id}`} name="priceBasis" defaultValue={v.priceBasis} className="input">
            <option value="net">Net (all-in)</option>
            <option value="plus_plus">“++” (before charges)</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`pu-${v.id}`}>++ uplift %</label>
          <input id={`pu-${v.id}`} name="priceUpliftPercent" type="number" step="any" min={0} max={100} defaultValue={n(v.priceUpliftPercent)} placeholder={String(defaultUplift)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`ps-${v.id}`}>Price comes from</label>
          <select id={`ps-${v.id}`} name="priceSource" defaultValue={v.priceSource ?? ""} className="input">
            <option value="">—</option>
            <option value="website">Venue website</option>
            <option value="supplier_quote">Supplier quote</option>
            <option value="manual">I checked it</option>
            <option value="ai_estimate">Estimate</option>
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`psu-${v.id}`}>Price source link</label>
          <input id={`psu-${v.id}`} name="priceSourceUrl" type="url" defaultValue={v.priceSourceUrl ?? ""} placeholder="https://…" className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`pk-${v.id}`}>What&apos;s included</label>
          <input id={`pk-${v.id}`} name="packageDetails" defaultValue={v.packageDetails ?? ""} className="input" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-5">
        <div>
          <label className="label" htmlFor={`f-${v.id}`}>Checked taxi fare</label>
          <input id={`f-${v.id}`} name="fareOverrideAed" type="number" step="any" min={0} defaultValue={n(v.fareOverrideAed)} placeholder="AED" className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`cmin-${v.id}`}>Min group</label>
          <input id={`cmin-${v.id}`} name="capacityMin" type="number" min={0} defaultValue={n(v.capacityMin)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`cmax-${v.id}`}>Max group</label>
          <input id={`cmax-${v.id}`} name="capacityMax" type="number" min={0} defaultValue={n(v.capacityMax)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`lat-${v.id}`}>Latitude</label>
          <input id={`lat-${v.id}`} name="lat" type="number" step="any" defaultValue={n(v.lat)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`lng-${v.id}`}>Longitude</label>
          <input id={`lng-${v.id}`} name="lng" type="number" step="any" defaultValue={n(v.lng)} className="input" />
        </div>
      </div>
      <fieldset>
        <legend className="label">Activity types</legend>
        <div className="flex flex-wrap gap-2">
          {ACTIVITY_CATEGORIES.map((c) => (
            <label key={c} className="flex cursor-pointer items-center rounded-full border border-border px-2.5 py-1 text-xs has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
              <input type="checkbox" name="categories" value={c} defaultChecked={v.categories.includes(c)} className="sr-only" /> {c}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor={`n-${v.id}`}>Notes</label>
        <textarea id={`n-${v.id}`} name="notes" rows={2} defaultValue={v.notes ?? ""} className="input" />
      </div>
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save details"}</button>
    </form>
  );
}

export function RejectForm({ id, eventId }: { id: string; eventId: string }) {
  const { state, pending, onSubmit } = useFormAction(rejectOption);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="eventId" value={eventId} />
      <div className="flex-1">
        <label className="sr-only" htmlFor={`rj-${id}`}>Reason for rejecting</label>
        <input id={`rj-${id}`} name="reason" placeholder="Reason, e.g. no private area for 28" className="input" />
        <label className="mt-1 flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" name="similarToo" /> Not for us: also avoid similar places in future research
        </label>
        <div className="mt-1"><FormMessage state={state?.ok ? undefined : state} /></div>
      </div>
      <button className="btn-secondary text-bad" disabled={pending}>{pending ? "Rejecting…" : "Reject"}</button>
    </form>
  );
}

const TAXI_RULES = [
  { value: "preference", label: "A preference", hint: "Venues over the limit stay in, just score a little lower" },
  { value: "strict", label: "A strict rule", hint: "Venues over the limit are ruled out" },
  { value: "ignore", label: "Ignore distance", hint: "Distance and taxi fares don't affect the ranking" },
] as const;

/** Per-event ranking priorities and how taxis count. */
export function PrioritiesForm({
  eventId,
  current,
  presetKey,
  taxiRule,
  taxiRiders,
  headcount,
}: {
  eventId: string;
  current: RankingWeights;
  presetKey: string;
  taxiRule: string;
  taxiRiders: number;
  headcount: number;
}) {
  const { state, pending, onSubmit } = useFormAction(setPriorities);
  const [preset, setPreset] = useState(presetKey);
  const [w, setW] = useState<RankingWeights>(current);
  const total = Object.values(w).reduce((a, b) => a + (Number(b) || 0), 0);
  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <input type="hidden" name="eventId" value={eventId} />
      <fieldset>
        <legend className="label">What matters most for this event?</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {[...Object.entries(PRIORITY_PRESETS), ["custom", { label: "Custom", hint: "Set each weight yourself", weights: null }] as const].map(([k, p]) => (
            <label key={k} className={cn("cursor-pointer rounded-lg border p-3 text-sm", preset === k ? "border-accent bg-accent-soft" : "border-border")}>
              <input type="radio" name="preset" value={k} checked={preset === k} onChange={() => { setPreset(k); if (p.weights) setW(p.weights); }} className="sr-only" />
              <span className="block font-medium">{p.label}</span>
              <span className="block text-xs text-muted">{p.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {preset === "custom" && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {(Object.keys(WEIGHT_LABELS) as (keyof RankingWeights)[]).map((k) => (
            <div key={k}>
              <label className="label text-xs" htmlFor={`pw-${k}`}>{WEIGHT_LABELS[k]}</label>
              <input id={`pw-${k}`} name={`w_${k}`} type="number" min={0} max={100} value={Number.isFinite(w[k]) ? w[k] : ""} onChange={(e) => setW({ ...w, [k]: e.target.value === "" ? NaN : Number(e.target.value) })} className="input" />
            </div>
          ))}
          <p className={cn("text-sm sm:col-span-3 lg:col-span-6", total === 100 ? "text-muted" : "text-bad")}>Total {total}% (must be 100%)</p>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <fieldset>
          <legend className="label">The taxi fare limit is…</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {TAXI_RULES.map((t) => (
              <label key={t.value} className="cursor-pointer rounded-lg border border-border p-3 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                <input type="radio" name="taxiRule" value={t.value} defaultChecked={taxiRule === t.value} className="sr-only" />
                <span className="block font-medium">{t.label}</span>
                <span className="block text-xs text-muted">{t.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="p-riders" className="label">People claiming taxis</label>
          <input id="p-riders" name="taxiRiders" type="number" min={0} max={headcount} defaultValue={taxiRiders} className="input" />
          <p className="hint">Of {headcount}. Only their taxis are counted in the budget. Use 0 if nobody claims.</p>
        </div>
      </div>
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending || (preset === "custom" && total !== 100)}>{pending ? "Saving…" : "Save priorities"}</button>
    </form>
  );
}
