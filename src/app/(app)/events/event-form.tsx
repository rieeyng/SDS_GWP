"use client";

import Link from "next/link";
import { useState } from "react";
import { saveEvent } from "@/app/actions/events";
import { useFormAction } from "@/components/use-form-action";
import { FormMessage } from "@/components/ui";
import { ACTIVITY_CATEGORIES } from "@/lib/defaults";

export type EventFormValues = {
  id?: string;
  name?: string | null;
  quarter?: string | null;
  year?: number | null;
  eventDate?: string | null;
  headcount?: number | null;
  status?: string;
  activityDescription?: string | null;
  activityCategories?: string[];
  budgetPerPersonUsd?: number | null;
  notes?: string | null;
  finalVenueId?: string | null;
};

export function EventForm({
  v = {},
  venueOptions,
  excludeDefault,
  canEdit,
}: {
  v?: EventFormValues;
  venueOptions: { id: string; name: string; area: string | null }[];
  excludeDefault: boolean;
  canEdit: boolean;
}) {
  const { state, pending, onSubmit } = useFormAction(saveEvent);
  const [venueChoice, setVenueChoice] = useState(v.finalVenueId ?? (v.id ? "" : venueOptions.length ? "" : "new"));
  const thisYear = new Date().getFullYear();
  const dupId = state?.error && state.message && /^[0-9a-f-]{36}$/.test(state.message) ? state.message : null;

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <fieldset disabled={!canEdit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="e-quarter" className="label">Quarter *</label>
            <select id="e-quarter" name="quarter" defaultValue={v.quarter ?? ""} className="input" required>
              <option value="" disabled>Choose</option>
              {["Q1", "Q2", "Q3", "Q4"].map((q) => <option key={q}>{q}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="e-year" className="label">Year *</label>
            <input id="e-year" name="year" type="number" min={2000} max={2100} defaultValue={v.year ?? thisYear} className="input" required />
          </div>
          <div>
            <label htmlFor="e-date" className="label">Date</label>
            <input id="e-date" name="eventDate" type="date" defaultValue={v.eventDate ?? ""} className="input" />
          </div>
          <div>
            <label htmlFor="e-hc" className="label">Participants</label>
            <input id="e-hc" name="headcount" type="number" min={1} defaultValue={v.headcount ?? ""} className="input" />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="e-name" className="label">Event name</label>
            <input id="e-name" name="name" defaultValue={v.name ?? ""} placeholder="Leave empty for “Q1 2027 Team Activity”" className="input" />
          </div>
          <div>
            <label htmlFor="e-status" className="label">Status</label>
            <select id="e-status" name="status" defaultValue={v.status ?? "completed"} className="input">
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="archived">Archived</option>
              {v.status === "draft" && <option value="draft">Draft</option>}
            </select>
          </div>
        </div>

        <fieldset className="rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-medium">Venue</legend>
          <label htmlFor="e-venue" className="sr-only">Venue</label>
          <select id="e-venue" name="venueChoice" value={venueChoice} onChange={(e) => setVenueChoice(e.target.value)} className="input">
            <option value="">No venue / not known</option>
            {venueOptions.map((o) => (
              <option key={o.id} value={o.id}>{o.name}{o.area ? ` (${o.area})` : ""}</option>
            ))}
            <option value="new">+ New venue…</option>
          </select>
          {venueChoice === "new" && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="e-nvn" className="label">New venue name *</label>
                <input id="e-nvn" name="newVenueName" className="input" />
              </div>
              <div>
                <label htmlFor="e-nva" className="label">Area</label>
                <input id="e-nva" name="newVenueArea" placeholder="e.g. Jumeirah" className="input" />
              </div>
              <p className="hint sm:col-span-2">You can add the venue&apos;s address, contacts and capacity later in the venue library.</p>
            </div>
          )}
          {venueChoice !== "" && (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" name="excludeVenue" defaultChecked={excludeDefault} className="mt-1" />
              <span>Exclude this venue from future recommendations (applies when the event is completed)</span>
            </label>
          )}
        </fieldset>

        <fieldset>
          <legend className="label">Activity type</legend>
          <div className="flex flex-wrap gap-2">
            {ACTIVITY_CATEGORIES.map((c) => (
              <label key={c} className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
                <input type="checkbox" name="activityCategories" value={c} defaultChecked={v.activityCategories?.includes(c)} className="sr-only" />
                {c}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <div>
            <label htmlFor="e-act" className="label">What did the team do?</label>
            <input id="e-act" name="activityDescription" defaultValue={v.activityDescription ?? ""} placeholder="e.g. Brunch and pool afternoon" className="input" />
          </div>
          <div>
            <label htmlFor="e-bpp" className="label">Budget per person (USD)</label>
            <input id="e-bpp" name="budgetPerPersonUsd" type="number" step="any" min={0} defaultValue={v.budgetPerPersonUsd ?? ""} className="input" />
          </div>
        </div>
        <div>
          <label htmlFor="e-notes" className="label">Notes</label>
          <textarea id="e-notes" name="notes" rows={3} defaultValue={v.notes ?? ""} className="input" />
        </div>
      </fieldset>
      <FormMessage state={state} />
      {dupId && <Link href={`/events/${dupId}`} className="btn-secondary">Open the existing event</Link>}
      {canEdit && <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : v.id ? "Save event" : "Record event"}</button>}
    </form>
  );
}
