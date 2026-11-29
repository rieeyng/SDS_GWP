"use client";

import { useMemo, useState } from "react";
import { estimateTaxiFare, type FareSettings } from "@/lib/calc/fare";
import { payablePrice, round2, summarizeBudget, utilizationPercent } from "@/lib/calc/budget";
import { formatAed, formatUsd, aedToUsd } from "@/lib/calc/money";
import { Badge, Card, SourceBadge, Stat } from "@/components/ui";

type Defaults = FareSettings & {
  headcount: number;
  budgetPerPersonUsd: number;
  usdToAed: number;
  peoplePerTaxi: number;
  returnTripReimbursed: boolean;
  defaultWaitMinutes: number;
  defaultSalikGates: number;
};

function Num({
  id,
  label,
  value,
  onChange,
  step = "any",
  hint,
  suffix,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (n: number) => void;
  step?: string;
  hint?: string;
  suffix?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          min={0}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
          className="input pr-12"
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted">{suffix}</span>}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function BudgetCalculator({ d }: { d: Defaults }) {
  const [headcount, setHeadcount] = useState(d.headcount);
  const [perPersonUsd, setPerPersonUsd] = useState(d.budgetPerPersonUsd);
  const [distanceKm, setDistanceKm] = useState(8);
  const [distanceIsRoad, setDistanceIsRoad] = useState(false);
  const [waitMin, setWaitMin] = useState(d.defaultWaitMinutes);
  const [gates, setGates] = useState(d.defaultSalikGates);
  const [returnTrip, setReturnTrip] = useState(d.returnTripReimbursed);
  const [venuePrice, setVenuePrice] = useState(180);
  const [basis, setBasis] = useState<"net" | "plus_plus">("net");
  const [uplift, setUplift] = useState(22);

  const ok = [headcount, perPersonUsd, distanceKm, waitMin, gates, venuePrice, uplift].every(Number.isFinite) && headcount > 0;

  const r = useMemo(() => {
    if (!ok) return null;
    const fare = estimateTaxiFare(
      distanceIsRoad ? { roadKm: distanceKm, waitMinutes: waitMin, salikGates: gates } : { straightLineKm: distanceKm, waitMinutes: waitMin, salikGates: gates },
      d
    );
    const budget = summarizeBudget({
      headcount,
      budgetPerPersonUsd: perPersonUsd,
      usdToAed: d.usdToAed,
      taxiFareOneWayAed: fare.fareAed,
      peoplePerTaxi: d.peoplePerTaxi,
      returnTripReimbursed: returnTrip,
    });
    const venuePayable = payablePrice(venuePrice, basis, uplift);
    const totalCost = round2(venuePayable * headcount + budget.transportAed);
    return {
      fare,
      budget,
      venuePayable,
      totalCost,
      costPerPerson: round2(totalCost / headcount),
      util: utilizationPercent(totalCost, budget.totalBudgetAed),
      remaining: round2(budget.totalBudgetAed - totalCost),
    };
  }, [ok, distanceIsRoad, distanceKm, waitMin, gates, d, headcount, perPersonUsd, returnTrip, venuePrice, basis, uplift]);

  const fareTone = r?.fare.band === "over" ? "bad" : r?.fare.band === "near" ? "warn" : "good";
  const fareText = r?.fare.band === "over" ? "Over the taxi limit" : r?.fare.band === "near" ? "Near the limit" : "Within the limit";

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-2">
        <Card title="Team and budget">
          <div className="grid grid-cols-2 gap-4">
            <Num id="hc" label="Participants" value={headcount} onChange={setHeadcount} step="1" />
            <Num id="pp" label="Budget per person" value={perPersonUsd} onChange={setPerPersonUsd} suffix="USD" />
          </div>
        </Card>
        <Card title="Taxi to the venue">
          <div className="space-y-4">
            <Num
              id="dist"
              label={distanceIsRoad ? "Road distance" : "Straight-line distance"}
              value={distanceKm}
              onChange={setDistanceKm}
              suffix="km"
              hint={distanceIsRoad ? undefined : `Road distance estimated as × ${d.roadDistanceFactor}`}
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={distanceIsRoad} onChange={(e) => setDistanceIsRoad(e.target.checked)} />
              I know the actual road distance
            </label>
            <div className="grid grid-cols-2 gap-4">
              <Num id="wait" label="Waiting in traffic" value={waitMin} onChange={setWaitMin} suffix="min" />
              <Num id="salik" label="Salik gates" value={gates} onChange={setGates} step="1" />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={returnTrip} onChange={(e) => setReturnTrip(e.target.checked)} />
              Return trip reimbursed
            </label>
          </div>
        </Card>
        <Card title="Venue price (optional check)">
          <div className="space-y-4">
            <Num id="vp" label="Price per person" value={venuePrice} onChange={setVenuePrice} suffix="AED" />
            <fieldset>
              <legend className="label">Price is quoted</legend>
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" name="basis" checked={basis === "net"} onChange={() => setBasis("net")} /> Net (all-in)
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="basis" checked={basis === "plus_plus"} onChange={() => setBasis("plus_plus")} /> &ldquo;++&rdquo;
                </label>
              </div>
            </fieldset>
            {basis === "plus_plus" && (
              <Num id="up" label="++ uplift (service, fees, VAT)" value={uplift} onChange={setUplift} suffix="%" hint="Confirm the exact percentage with each venue." />
            )}
          </div>
        </Card>
      </div>

      <div className="space-y-4 lg:col-span-3">
        {!r ? (
          <Card><p className="text-sm text-muted">Fill in all fields with numbers to see the results.</p></Card>
        ) : (
          <>
            <Card title="Taxi fare (one way, per taxi)" action={<SourceBadge kind="estimate" />}>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="text-3xl font-semibold tabular-nums">{formatAed(r.fare.fareAed)}</div>
                  <div className="text-sm text-muted">for about {r.fare.roadKm} km of road · limit {formatAed(d.taxiLimitOneWayAed, { decimals: 0 })}</div>
                </div>
                <Badge tone={fareTone}>{fareText}</Badge>
              </div>
            </Card>
            <Card title="Budget">
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3">
                <Stat label="Total budget" hint={formatUsd(r.budget.totalBudgetUsd)}>
                  <span className="font-semibold tabular-nums">{formatAed(r.budget.totalBudgetAed)}</span>
                </Stat>
                <Stat label="Taxis" hint={`${r.budget.taxis} taxis × ${r.budget.tripsPerTaxi} trip${r.budget.tripsPerTaxi > 1 ? "s" : ""}`}>
                  <span className="font-semibold tabular-nums">{formatAed(r.budget.transportAed)}</span>
                </Stat>
                <Stat label="Left for venue, per person" hint={formatUsd(aedToUsd(r.budget.remainingPerPersonAed, d.usdToAed))}>
                  <span className="font-semibold tabular-nums">{formatAed(r.budget.remainingPerPersonAed)}</span>
                </Stat>
              </div>
            </Card>
            <Card
              title="With this venue price"
              action={<Badge tone={r.remaining < 0 ? "bad" : r.util > 95 ? "warn" : "good"}>{r.remaining < 0 ? "Over budget" : "Within budget"}</Badge>}
            >
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3">
                <Stat label="Payable per person" hint={basis === "plus_plus" ? `${formatAed(venuePrice)} + ${uplift}%` : "Net price"}>
                  <span className="font-semibold tabular-nums">{formatAed(r.venuePayable)}</span>
                </Stat>
                <Stat label="Total incl. taxis" hint={`${formatAed(r.costPerPerson)} per person`}>
                  <span className="font-semibold tabular-nums">{formatAed(r.totalCost)}</span>
                </Stat>
                <Stat label={r.remaining < 0 ? "Over by" : "Remaining"} hint={`${r.util}% of budget used`}>
                  <span className={`font-semibold tabular-nums ${r.remaining < 0 ? "text-bad" : ""}`}>{formatAed(Math.abs(r.remaining))}</span>
                </Stat>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${r.util}% of budget used`}>
                <div
                  className={`h-full rounded-full ${r.remaining < 0 ? "bg-bad" : r.util > 95 ? "bg-warn" : "bg-good"}`}
                  style={{ width: `${Math.min(r.util, 100)}%` }}
                />
              </div>
            </Card>
            <p className="text-xs text-muted">
              Fares use the Dubai Taxi tariff in Settings (start AED {d.taxiStartFareAed}, AED {d.taxiPerKmAed}/km, AED {d.taxiWaitPerMinAed}/min waiting,
              AED {d.taxiSalikPerGateAed} per Salik gate, minimum AED {d.taxiMinFareAed}). Nothing here is saved; it&apos;s for quick checks.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
