"use client";

import { useMemo, useState } from "react";
import { ACTIVITY_CATEGORIES } from "@/lib/defaults";
import { maxRoadKmForFare } from "@/lib/calc/fare";
import { summarizeBudget } from "@/lib/calc/budget";
import { formatAed } from "@/lib/calc/money";
import { cn } from "@/components/ui";

export type RequirementDefaults = {
  quarter: string;
  year: number;
  name: string;
  preferredDate: string;
  alt1: string;
  alt2: string;
  durationHours: number | null;
  headcount: number;
  startAddress: string;
  startLat: number | null;
  startLng: number | null;
  preferredArea: string;
  radiusKm: number;
  maxTaxiFareAed: number;
  transportNotes: string;
  budgetPerPersonUsd: number;
  minBudgetPerPersonUsd: number | null;
  totalBudgetUsd: number | null;
  budgetIncludes: string[];
  activityCategories: string[];
  mandatoryCategories: string[];
  instructions: string;
  allowRevisits: boolean;
  taxiRule: string;
  taxiRiders: number | null;
  tasteNotes: string;
};

export type FareModel = {
  usdToAed: number;
  peoplePerTaxi: number;
  returnTripReimbursed: boolean;
  taxiStartFareAed: number;
  taxiPerKmAed: number;
  taxiWaitPerMinAed: number;
  taxiSalikPerGateAed: number;
  taxiMinFareAed: number;
  roadDistanceFactor: number;
};

export const STEP_TITLES = ["Event details", "Location & taxis", "Budget", "Preferences"] as const;

const INCLUDES = [
  ["food", "Food & drinks"],
  ["activities", "Activities"],
  ["venue", "Venue fees"],
  ["transport", "Taxis"],
  ["taxes", "Service charge & VAT"],
] as const;

/**
 * All requirement fields, grouped in four steps. Every step stays in the page
 * (just hidden), so nothing typed is lost when moving between steps.
 */
export function RequirementsFields({ d, fare, step }: { d: RequirementDefaults; fare: FareModel; step: number | "all" }) {
  const [headcount, setHeadcount] = useState(d.headcount);
  const [budgetPp, setBudgetPp] = useState(d.budgetPerPersonUsd);
  const [total, setTotal] = useState<number | null>(d.totalBudgetUsd);
  const [taxi, setTaxi] = useState(d.maxTaxiFareAed);
  const [riders, setRiders] = useState<number | null>(d.taxiRiders);
  const [cats, setCats] = useState<string[]>(d.activityCategories);
  const [must, setMust] = useState<string[]>(d.mandatoryCategories);

  const show = (n: number) => step === "all" || step === n;
  const section = (n: number) => cn("space-y-4", !show(n) && "hidden", step === "all" && "rounded-lg border border-border p-4");

  const budget = useMemo(() => {
    if (!(headcount > 0) || !(budgetPp > 0) || !(taxi > 0)) return null;
    return summarizeBudget({
      headcount,
      budgetPerPersonUsd: budgetPp,
      totalBudgetUsd: total,
      usdToAed: fare.usdToAed,
      taxiFareOneWayAed: taxi,
      peoplePerTaxi: fare.peoplePerTaxi,
      returnTripReimbursed: fare.returnTripReimbursed,
      taxiRiders: riders,
    });
  }, [headcount, budgetPp, total, taxi, fare, riders]);
  const reach = taxi > 0 ? maxRoadKmForFare(taxi, { ...fare, taxiLimitOneWayAed: taxi }) : 0;

  return (
    <>
      {/* Step 1 */}
      <fieldset className={section(0)} aria-label={STEP_TITLES[0]}>
        {step === "all" && <legend className="px-1 text-sm font-semibold">{STEP_TITLES[0]}</legend>}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="r-quarter" className="label">Quarter *</label>
            <select id="r-quarter" name="quarter" defaultValue={d.quarter} required className="input">
              {["Q1", "Q2", "Q3", "Q4"].map((q) => <option key={q}>{q}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="r-year" className="label">Year *</label>
            <input id="r-year" name="year" type="number" min={2020} max={2100} defaultValue={d.year} required className="input" />
          </div>
          <div>
            <label htmlFor="r-hc" className="label">Participants *</label>
            <input id="r-hc" name="headcount" type="number" min={1} required value={Number.isFinite(headcount) ? headcount : ""} onChange={(e) => setHeadcount(Number(e.target.value))} className="input" />
          </div>
        </div>
        <div>
          <label htmlFor="r-name" className="label">Event name</label>
          <input id="r-name" name="name" defaultValue={d.name} placeholder="Leave empty for “Q1 2027 Team Activity”" className="input" />
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="r-date" className="label">Preferred date</label>
            <input id="r-date" name="preferredDate" type="date" defaultValue={d.preferredDate} className="input" />
          </div>
          <div>
            <label htmlFor="r-alt1" className="label">Alternative date</label>
            <input id="r-alt1" name="alt1" type="date" defaultValue={d.alt1} className="input" />
          </div>
          <div>
            <label htmlFor="r-alt2" className="label">Second alternative</label>
            <input id="r-alt2" name="alt2" type="date" defaultValue={d.alt2} className="input" />
          </div>
          <div>
            <label htmlFor="r-dur" className="label">Duration (hours)</label>
            <input id="r-dur" name="durationHours" type="number" step="0.5" min={0.5} max={24} defaultValue={d.durationHours ?? ""} className="input" />
          </div>
        </div>
      </fieldset>

      {/* Step 2 */}
      <fieldset className={section(1)} aria-label={STEP_TITLES[1]}>
        {step === "all" && <legend className="px-1 text-sm font-semibold">{STEP_TITLES[1]}</legend>}
        <div>
          <label htmlFor="r-start" className="label">Starting point *</label>
          <input id="r-start" name="startAddress" defaultValue={d.startAddress} required className="input" />
          <input type="hidden" name="startLat" value={d.startLat ?? ""} />
          <input type="hidden" name="startLng" value={d.startLng ?? ""} />
          <p className="hint">
            {d.startLat != null ? "Uses the office pin from Settings for distances." : "The office isn't pinned yet — set it in Settings, or taxi fares can't be estimated."}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="r-radius" className="label">Search radius (km) *</label>
            <input id="r-radius" name="radiusKm" type="number" step="0.5" min={0.5} max={50} defaultValue={d.radiusKm} required className="input" />
            <p className="hint">Straight-line distance from the starting point.</p>
          </div>
          <div>
            <label htmlFor="r-taxi" className="label">Taxi limit, one way (AED) *</label>
            <input id="r-taxi" name="maxTaxiFareAed" type="number" step="1" min={5} required value={Number.isFinite(taxi) ? taxi : ""} onChange={(e) => setTaxi(Number(e.target.value))} className="input" />
            <p className="hint">≈ {reach.toFixed(1)} km of road in free-flowing traffic.</p>
          </div>
          <div>
            <label htmlFor="r-area" className="label">Preferred area</label>
            <input id="r-area" name="preferredArea" defaultValue={d.preferredArea} placeholder="e.g. Dubai Marina" className="input" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <div>
            <label htmlFor="r-taxirule" className="label">The taxi limit is…</label>
            <select id="r-taxirule" name="taxiRule" defaultValue={d.taxiRule} className="input">
              <option value="preference">A preference: far venues stay in but score lower</option>
              <option value="strict">A strict rule: venues over the limit are ruled out</option>
              <option value="ignore">Not important: ignore distance and taxi fares</option>
            </select>
          </div>
          <div>
            <label htmlFor="r-riders" className="label">People claiming taxis</label>
            <input id="r-riders" name="taxiRiders" type="number" min={0} value={riders ?? ""} onChange={(e) => setRiders(e.target.value === "" ? null : Number(e.target.value))} placeholder={`All ${headcount}`} className="input" />
          </div>
        </div>
        <div>
          <label htmlFor="r-transport" className="label">Transport notes</label>
          <input id="r-transport" name="transportNotes" defaultValue={d.transportNotes} placeholder="e.g. Near a metro station is a plus" className="input" />
        </div>
      </fieldset>

      {/* Step 3 */}
      <fieldset className={section(2)} aria-label={STEP_TITLES[2]}>
        {step === "all" && <legend className="px-1 text-sm font-semibold">{STEP_TITLES[2]}</legend>}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="r-bpp" className="label">Maximum per person (USD) *</label>
            <input id="r-bpp" name="budgetPerPersonUsd" type="number" step="any" min={1} required value={Number.isFinite(budgetPp) ? budgetPp : ""} onChange={(e) => setBudgetPp(Number(e.target.value))} className="input" />
          </div>
          <div>
            <label htmlFor="r-min" className="label">Minimum per person (USD)</label>
            <input id="r-min" name="minBudgetPerPersonUsd" type="number" step="any" min={0} defaultValue={d.minBudgetPerPersonUsd ?? ""} className="input" />
          </div>
          <div>
            <label htmlFor="r-total" className="label">Total budget (USD)</label>
            <input id="r-total" name="totalBudgetUsd" type="number" step="any" min={1} value={total ?? ""} onChange={(e) => setTotal(e.target.value === "" ? null : Number(e.target.value))} placeholder="Per person × participants" className="input" />
          </div>
        </div>
        <fieldset>
          <legend className="label">The budget covers</legend>
          <div className="flex flex-wrap gap-2">
            {INCLUDES.map(([v, l]) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
                <input type="checkbox" name="budgetIncludes" value={v} defaultChecked={d.budgetIncludes.includes(v)} className="sr-only" /> {l}
              </label>
            ))}
          </div>
        </fieldset>
        {budget && (
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-surface-2 p-4 text-sm sm:grid-cols-4" aria-live="polite">
            <div><div className="text-xs text-muted">Total</div><div className="font-semibold">{formatAed(budget.totalBudgetAed)}</div></div>
            <div><div className="text-xs text-muted">Per person</div><div className="font-semibold">{formatAed(budget.perPersonAed)}</div></div>
            <div><div className="text-xs text-muted">Taxi reserve (max)</div><div className="font-semibold">{formatAed(budget.transportAed)}</div></div>
            <div><div className="text-xs text-muted">Left per person for venue</div><div className="font-semibold">{formatAed(budget.remainingPerPersonAed)}</div></div>
          </div>
        )}
      </fieldset>

      {/* Step 4 */}
      <fieldset className={section(3)} aria-label={STEP_TITLES[3]}>
        {step === "all" && <legend className="px-1 text-sm font-semibold">{STEP_TITLES[3]}</legend>}
        <fieldset>
          <legend className="label">Activity types (tap to choose, tap “must” for a requirement)</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ACTIVITY_CATEGORIES.map((c) => {
              const on = cats.includes(c);
              const req = must.includes(c);
              return (
                <div key={c} className={cn("flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm", on ? "border-accent bg-accent-soft" : "border-border")}>
                  <label className="flex flex-1 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      name="activityCategories"
                      value={c}
                      checked={on}
                      onChange={(e) => {
                        setCats(e.target.checked ? [...cats, c] : cats.filter((x) => x !== c));
                        if (!e.target.checked) setMust(must.filter((x) => x !== c));
                      }}
                    />
                    {c}
                  </label>
                  {on && (
                    <label className={cn("flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs", req ? "bg-accent text-white" : "bg-surface text-muted")}>
                      <input type="checkbox" name="mandatoryCategories" value={c} checked={req} onChange={(e) => setMust(e.target.checked ? [...must, c] : must.filter((x) => x !== c))} className="sr-only" />
                      {req ? "Must have" : "Must?"}
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
        <div>
          <label htmlFor="r-taste" className="label">What are you looking for? (in your own words)</label>
          <textarea id="r-taste" name="tasteNotes" rows={2} defaultValue={d.tasteNotes} placeholder="e.g. Something active and hands-on, good value for money — not just a restaurant" className="input" />
          <p className="hint">Used to guide research, together with what you mark “More like this” or “Not for us”.</p>
        </div>
        <div>
          <label htmlFor="r-instr" className="label">Other wishes</label>
          <textarea id="r-instr" name="instructions" rows={3} defaultValue={d.instructions} placeholder="e.g. Halal food, vegetarian options, private area, not on a Thursday evening" className="input" />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="allowRevisits" defaultChecked={d.allowRevisits} className="mt-1" />
          <span>Allow venues the team has visited before</span>
        </label>
      </fieldset>
    </>
  );
}
