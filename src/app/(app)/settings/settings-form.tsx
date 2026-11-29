"use client";

import { useFormAction } from "@/components/use-form-action";
import { useState, useTransition } from "react";
import { saveSettings, lookupAddress } from "@/app/actions/settings";
import type { RankingWeights } from "@/lib/db/schema";
import { WEIGHT_LABELS } from "@/lib/defaults";
import { maxRoadKmForFare } from "@/lib/calc/fare";
import { formatAed } from "@/lib/calc/money";
import { Card, FormMessage, Badge } from "@/components/ui";

type S = {
  companyName: string;
  officeAddress: string;
  officeLat: number | null;
  officeLng: number | null;
  officeLocationConfirmed: boolean;
  defaultHeadcount: number;
  usdToAed: number;
  budgetPerPersonUsd: number;
  taxiStartFareAed: number;
  taxiPerKmAed: number;
  taxiWaitPerMinAed: number;
  taxiSalikPerGateAed: number;
  taxiMinFareAed: number;
  taxiLimitOneWayAed: number;
  peoplePerTaxi: number;
  returnTripReimbursed: boolean;
  roadDistanceFactor: number;
  defaultWaitMinutes: number;
  defaultSalikGates: number;
  defaultRadiusKm: number;
  excludeVisitedByDefault: boolean;
  rankingWeights: RankingWeights;
};

function Field({
  name,
  label,
  defaultValue,
  suffix,
  hint,
  step = "any",
}: {
  name: string;
  label: string;
  defaultValue: number | string | null;
  suffix?: string;
  hint?: string;
  step?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className="label">{label}</label>
      <div className="relative">
        <input id={name} name={name} type="number" step={step} inputMode="decimal" defaultValue={defaultValue ?? ""} className="input pr-14" />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted">{suffix}</span>}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function SettingsForm({ s, canEdit }: { s: S; canEdit: boolean }) {
  const { state, pending, onSubmit } = useFormAction(saveSettings);
  const [address, setAddress] = useState(s.officeAddress);
  const [lat, setLat] = useState<string>(s.officeLat?.toString() ?? "");
  const [lng, setLng] = useState<string>(s.officeLng?.toString() ?? "");
  const [lookupMsg, setLookupMsg] = useState<string | null>(null);
  const [looking, startLookup] = useTransition();
  const [weights, setWeights] = useState<RankingWeights>(s.rankingWeights);
  const total = Object.values(weights).reduce((a, b) => a + (Number(b) || 0), 0);

  const latN = Number(lat);
  const lngN = Number(lng);
  const hasPoint = lat !== "" && lng !== "" && Number.isFinite(latN) && Number.isFinite(lngN);
  const d = 0.01;
  const mapSrc = hasPoint
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${lngN - d},${latN - d},${lngN + d},${latN + d}&layer=mapnik&marker=${latN},${lngN}`
    : null;

  function lookup() {
    setLookupMsg(null);
    startLookup(async () => {
      const r = await lookupAddress(address);
      if ("error" in r) setLookupMsg(r.error);
      else {
        setLat(r.lat.toFixed(6));
        setLng(r.lng.toFixed(6));
        setLookupMsg(`Found: ${r.label}. Check the pin on the map, then tick "confirmed" and save.`);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <fieldset disabled={!canEdit} className="space-y-4">
        <Card title="Company">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="companyName" className="label">Company name</label>
              <input id="companyName" name="companyName" defaultValue={s.companyName} className="input" />
            </div>
            <Field name="defaultHeadcount" label="Typical headcount" defaultValue={s.defaultHeadcount} step="1" suffix="people" />
          </div>
        </Card>

        <Card title="Office (starting point for distances and taxi fares)" action={s.officeLocationConfirmed ? <Badge tone="good">Confirmed</Badge> : <Badge tone="warn">Not confirmed</Badge>}>
          <div id="office" className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <div>
                <label htmlFor="officeAddress" className="label">Address</label>
                <div className="flex gap-2">
                  <input id="officeAddress" name="officeAddress" value={address} onChange={(e) => setAddress(e.target.value)} className="input" />
                  <button type="button" onClick={lookup} className="btn-secondary shrink-0" disabled={looking || !canEdit}>
                    {looking ? "Finding…" : "Find on map"}
                  </button>
                </div>
                {lookupMsg && <p className="hint">{lookupMsg}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="officeLat" className="label">Latitude</label>
                  <input id="officeLat" name="officeLat" value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" className="input" />
                </div>
                <div>
                  <label htmlFor="officeLng" className="label">Longitude</label>
                  <input id="officeLng" name="officeLng" value={lng} onChange={(e) => setLng(e.target.value)} inputMode="decimal" className="input" />
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="officeLocationConfirmed" defaultChecked={s.officeLocationConfirmed} className="mt-1" />
                <span>The pin on the map is our office entrance (Butterfly Building). Distances and taxi estimates start here.</span>
              </label>
              <p className="hint">Tip: if the search pin is off, find the building on openstreetmap.org, right-click → &ldquo;Show address&rdquo;, and copy the coordinates here.</p>
            </div>
            <div className="overflow-hidden rounded-lg border border-border bg-surface-2">
              {mapSrc ? (
                <iframe title="Office location map" src={mapSrc} className="h-64 w-full" loading="lazy" />
              ) : (
                <div className="flex h-64 items-center justify-center p-6 text-center text-sm text-muted">Use &ldquo;Find on map&rdquo; or enter coordinates to see the pin.</div>
              )}
            </div>
          </div>
        </Card>

        <Card title="Budget and currency">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field name="budgetPerPersonUsd" label="Budget per person (quarter)" defaultValue={s.budgetPerPersonUsd} suffix="USD" hint="Covers taxis, food, activity, venue fees and taxes." />
            <Field name="usdToAed" label="Exchange rate" defaultValue={s.usdToAed} suffix="AED/USD" hint="The dirham is pegged at 3.6725." />
            <Field name="defaultRadiusKm" label="Default search radius" defaultValue={s.defaultRadiusKm} suffix="km" hint="Straight-line distance from the office." />
          </div>
        </Card>

        <Card title="Taxi reimbursement and fare model">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field name="taxiLimitOneWayAed" label="Limit, one way per taxi" defaultValue={s.taxiLimitOneWayAed} suffix="AED" hint={`≈ ${maxRoadKmForFare(s.taxiLimitOneWayAed, s).toFixed(1)} km of road in free-flowing traffic`} />
            <Field name="peoplePerTaxi" label="People per taxi" defaultValue={s.peoplePerTaxi} step="1" hint="Dubai taxis carry up to 4." />
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="returnTripReimbursed" defaultChecked={s.returnTripReimbursed} /> Return trip reimbursed
              </label>
            </div>
            <Field name="taxiStartFareAed" label="Starting fare" defaultValue={s.taxiStartFareAed} suffix="AED" />
            <Field name="taxiPerKmAed" label="Rate per km" defaultValue={s.taxiPerKmAed} suffix="AED" hint="RTA adjusts this monthly with fuel prices." />
            <Field name="taxiMinFareAed" label="Minimum fare" defaultValue={s.taxiMinFareAed} suffix="AED" />
            <Field name="taxiWaitPerMinAed" label="Waiting, per minute" defaultValue={s.taxiWaitPerMinAed} suffix="AED" />
            <Field name="taxiSalikPerGateAed" label="Salik toll per gate" defaultValue={s.taxiSalikPerGateAed} suffix="AED" />
            <Field name="roadDistanceFactor" label="Road distance factor" defaultValue={s.roadDistanceFactor} suffix="×" hint="Road km ≈ straight-line km × this, until real routing is added." />
            <Field name="defaultWaitMinutes" label="Assumed waiting" defaultValue={s.defaultWaitMinutes} suffix="min" />
            <Field name="defaultSalikGates" label="Assumed Salik gates" defaultValue={s.defaultSalikGates} step="1" />
          </div>
          <p className="mt-4 text-xs text-muted">Fare estimate = start + per km × road km + waiting + Salik, never below the minimum. Current limit: {formatAed(s.taxiLimitOneWayAed)} each way.</p>
        </Card>

        <Card title="Recommendations" action={<Badge tone={total === 100 ? "good" : "bad"}>Total {total}%</Badge>}>
          <label className="mb-4 flex items-center gap-2 text-sm">
            <input type="checkbox" name="excludeVisitedByDefault" defaultChecked={s.excludeVisitedByDefault} /> Exclude previously visited venues by default
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            {(Object.keys(WEIGHT_LABELS) as (keyof RankingWeights)[]).map((k) => (
              <div key={k}>
                <label htmlFor={`w_${k}`} className="label">{WEIGHT_LABELS[k]}</label>
                <div className="relative">
                  <input
                    id={`w_${k}`}
                    name={`w_${k}`}
                    type="number"
                    min={0}
                    max={100}
                    step="1"
                    value={Number.isFinite(weights[k]) ? weights[k] : ""}
                    onChange={(e) => setWeights({ ...weights, [k]: e.target.value === "" ? NaN : Number(e.target.value) })}
                    className="input pr-10"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted">%</span>
                </div>
              </div>
            ))}
          </div>
          {total !== 100 && <p className="mt-3 text-sm text-bad">Weights must add up to 100%.</p>}
        </Card>
      </fieldset>

      {canEdit ? (
        <div className="sticky bottom-20 z-10 flex flex-col gap-2 rounded-xl border border-border bg-surface/95 p-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between lg:bottom-4">
          <div className="min-h-5 flex-1"><FormMessage state={state} /></div>
          <button className="btn-primary" disabled={pending || total !== 100}>{pending ? "Saving…" : "Save settings"}</button>
        </div>
      ) : (
        <p className="text-sm text-muted">You have view-only access. Ask an Admin or Organizer to change settings.</p>
      )}
    </form>
  );
}
