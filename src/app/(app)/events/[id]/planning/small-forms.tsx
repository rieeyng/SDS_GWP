"use client";

import { useEffect, useRef } from "react";
import { addFromLibrary, rejectOption, updateOption, updateRequirements } from "@/app/actions/planning";
import { useFormAction } from "@/components/use-form-action";
import { FormMessage } from "@/components/ui";
import { ACTIVITY_CATEGORIES } from "@/lib/defaults";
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
    <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <input type="hidden" name="eventId" value={eventId} />
      <div className="flex-1">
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
        <div className="mt-1"><FormMessage state={state?.ok ? undefined : state} /></div>
      </div>
      <button className="btn-secondary text-bad" disabled={pending}>{pending ? "Rejecting…" : "Reject"}</button>
    </form>
  );
}
