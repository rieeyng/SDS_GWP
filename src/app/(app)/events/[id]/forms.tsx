"use client";

import { useEffect, useRef } from "react";
import { addDecision, addExpense, addFeedback } from "@/app/actions/events";
import { useFormAction } from "@/components/use-form-action";
import { FormMessage } from "@/components/ui";
import type { FormState } from "@/app/actions/types";

/** Clears the form after a successful add, keeps input after an error. */
function useResettingForm(action: (p: FormState, d: FormData) => Promise<FormState>) {
  const f = useFormAction(action);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (f.state?.ok) ref.current?.reset();
  }, [f.state]);
  return { ...f, ref };
}

export function ExpenseForm({ eventId }: { eventId: string }) {
  const { state, pending, onSubmit, ref } = useResettingForm(addExpense);
  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-3 rounded-lg bg-surface-2 p-4">
      <input type="hidden" name="eventId" value={eventId} />
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <div>
          <label htmlFor="x-cat" className="label">Category</label>
          <select id="x-cat" name="category" defaultValue="venue" className="input">
            <option value="venue">Venue</option>
            <option value="food">Food & drinks</option>
            <option value="activity">Activity</option>
            <option value="transport">Transport / taxis</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label htmlFor="x-desc" className="label">Description</label>
          <input id="x-desc" name="description" placeholder="e.g. Brunch package, 23 people" className="input" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="x-est" className="label">Estimated (AED)</label>
          <input id="x-est" name="estimatedAed" type="number" step="any" min={0} className="input" />
        </div>
        <div>
          <label htmlFor="x-act" className="label">Actual (AED)</label>
          <input id="x-act" name="actualAed" type="number" step="any" min={0} className="input" />
        </div>
      </div>
      <FormMessage state={state} />
      <button className="btn-secondary" disabled={pending}>{pending ? "Adding…" : "Add cost"}</button>
    </form>
  );
}

export function FeedbackForm({ eventId }: { eventId: string }) {
  const { state, pending, onSubmit, ref } = useResettingForm(addFeedback);
  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-3 rounded-lg bg-surface-2 p-4">
      <input type="hidden" name="eventId" value={eventId} />
      <fieldset>
        <legend className="label">Rating</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex cursor-pointer items-center rounded-lg border border-border bg-surface px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
              <input type="radio" name="rating" value={n} className="sr-only" />★ {n}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="f-who" className="label">From</label>
          <input id="f-who" name="respondent" placeholder="Name, or “Team summary”" className="input" />
        </div>
        <div>
          <label htmlFor="f-ret" className="label">Would go again?</label>
          <select id="f-ret" name="wouldReturn" defaultValue="" className="input">
            <option value="">Not asked</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="f-com" className="label">Comments</label>
        <textarea id="f-com" name="comments" rows={2} className="input" />
      </div>
      <FormMessage state={state} />
      <button className="btn-secondary" disabled={pending}>{pending ? "Adding…" : "Add feedback"}</button>
    </form>
  );
}

export function DecisionForm({ eventId, venueOptions, defaultVenueId }: { eventId: string; venueOptions: { id: string; name: string }[]; defaultVenueId?: string | null }) {
  const { state, pending, onSubmit, ref } = useResettingForm(addDecision);
  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-3 rounded-lg bg-surface-2 p-4">
      <input type="hidden" name="eventId" value={eventId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="d-dec" className="label">Decision</label>
          <select id="d-dec" name="decision" defaultValue="selected" className="input">
            <option value="selected">Chosen</option>
            <option value="rejected">Rejected</option>
            <option value="shortlisted">Shortlisted</option>
            <option value="note">General note</option>
          </select>
        </div>
        <div>
          <label htmlFor="d-venue" className="label">Venue</label>
          <select id="d-venue" name="venueChoice" defaultValue={defaultVenueId ?? ""} className="input">
            <option value="">— None —</option>
            {venueOptions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="d-reason" className="label">Reason *</label>
        <textarea id="d-reason" name="reason" rows={2} placeholder="e.g. Close to the office and had a private area for 25" className="input" />
      </div>
      <FormMessage state={state} />
      <button className="btn-secondary" disabled={pending}>{pending ? "Saving…" : "Record decision"}</button>
    </form>
  );
}
