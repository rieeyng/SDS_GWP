"use client";

import Link from "next/link";
import { saveVenue } from "@/app/actions/venues";
import { useFormAction } from "@/components/use-form-action";
import { FormMessage } from "@/components/ui";

export type VenueFormValues = {
  id?: string;
  name?: string | null;
  type?: string | null;
  brand?: string | null;
  area?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  capacityMin?: number | null;
  capacityMax?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
  notes?: string | null;
  excludeFromRecommendations?: boolean;
};

function T({ name, label, v, type = "text", hint, placeholder }: { name: string; label: string; v?: string | number | null; type?: string; hint?: string; placeholder?: string }) {
  return (
    <div>
      <label htmlFor={`v-${name}`} className="label">{label}</label>
      <input id={`v-${name}`} name={name} type={type} step={type === "number" ? "any" : undefined} defaultValue={v ?? ""} placeholder={placeholder} className="input" />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function VenueForm({ v = {}, canEdit }: { v?: VenueFormValues; canEdit: boolean }) {
  const { state, pending, onSubmit } = useFormAction(saveVenue);
  const duplicateId = state?.error && state.message && /^[0-9a-f-]{36}$/.test(state.message) ? state.message : null;
  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <fieldset disabled={!canEdit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <T name="name" label="Venue name *" v={v.name} placeholder="e.g. Andaz Dubai The Palm" />
          <T name="type" label="Type" v={v.type} placeholder="Restaurant, hotel, activity centre…" />
          <T name="brand" label="Brand / group" v={v.brand} placeholder="e.g. Hyatt" />
          <T name="area" label="Area" v={v.area} placeholder="e.g. Dubai Media City" hint="Name + area are used to spot duplicates." />
          <div className="sm:col-span-2">
            <T name="address" label="Full address" v={v.address} />
          </div>
          <T name="lat" label="Latitude" v={v.lat} type="number" hint="Optional. Needed later for distance and taxi estimates." />
          <T name="lng" label="Longitude" v={v.lng} type="number" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <T name="website" label="Website" v={v.website} placeholder="www.example.com" />
          <T name="phone" label="Phone" v={v.phone} type="tel" />
          <T name="email" label="Email" v={v.email} type="email" />
          <T name="capacityMin" label="Minimum group size" v={v.capacityMin} type="number" />
          <T name="capacityMax" label="Maximum group size" v={v.capacityMax} type="number" />
          <div className="grid grid-cols-2 gap-3">
            <T name="rating" label="Public rating" v={v.rating} type="number" hint="0–5" />
            <T name="reviewCount" label="Reviews" v={v.reviewCount} type="number" />
          </div>
        </div>
        <div>
          <label htmlFor="v-notes" className="label">Notes</label>
          <textarea id="v-notes" name="notes" rows={3} defaultValue={v.notes ?? ""} className="input" />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="excludeFromRecommendations" defaultChecked={v.excludeFromRecommendations ?? false} className="mt-1" />
          <span>Exclude from recommendations (e.g. the team has already been here)</span>
        </label>
        <p className="text-xs text-muted">Everything entered here is recorded as entered by you (source: manual).</p>
      </fieldset>
      <FormMessage state={state} />
      {duplicateId && (
        <Link href={`/venues/${duplicateId}`} className="btn-secondary">Open the existing venue</Link>
      )}
      {canEdit && (
        <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : v.id ? "Save venue" : "Add venue"}</button>
      )}
    </form>
  );
}
