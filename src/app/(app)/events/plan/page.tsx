import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { activeEvent } from "@/lib/planning";
import { PageHeader } from "@/components/ui";
import { PlanWizard } from "./wizard";

export const metadata = { title: "Plan a new event" };

/** The next quarter after today (Dubai time). */
function nextQuarter(now = new Date()) {
  const m = Number(now.toLocaleString("en-US", { timeZone: "Asia/Dubai", month: "numeric" }));
  const y = Number(now.toLocaleString("en-US", { timeZone: "Asia/Dubai", year: "numeric" }));
  const q = Math.floor((m - 1) / 3) + 1;
  return q === 4 ? { quarter: "Q1", year: y + 1 } : { quarter: `Q${q + 1}`, year: y };
}

export default async function PlanPage() {
  await requireUser(["admin", "organizer"]);
  const [s, active] = await Promise.all([getSettings(), activeEvent()]);
  const nq = nextQuarter();
  return (
    <>
      <Link href="/events" className="text-sm text-muted hover:text-text">← Events</Link>
      <PageHeader title="Plan a new event" description="Four short steps. Company defaults are filled in — change anything for this event." />
      {active && (
        <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          {active.event.name} is already being planned. <Link href={`/events/${active.event.id}`} className="font-medium underline">Open it</Link> — or continue to plan another.
        </p>
      )}
      <PlanWizard
        d={{
          quarter: nq.quarter,
          year: nq.year,
          name: "",
          preferredDate: "",
          alt1: "",
          alt2: "",
          durationHours: null,
          headcount: s.defaultHeadcount,
          startAddress: s.officeAddress,
          startLat: s.officeLat,
          startLng: s.officeLng,
          preferredArea: "",
          radiusKm: s.defaultRadiusKm,
          maxTaxiFareAed: s.taxiLimitOneWayAed,
          transportNotes: "",
          budgetPerPersonUsd: s.budgetPerPersonUsd,
          minBudgetPerPersonUsd: null,
          totalBudgetUsd: null,
          budgetIncludes: ["food", "activities", "venue", "transport", "taxes"],
          activityCategories: [],
          mandatoryCategories: [],
          instructions: "",
          allowRevisits: !s.excludeVisitedByDefault,
          taxiRule: "preference",
          taxiRiders: null,
          tasteNotes: "",
        }}
        fare={s}
      />
    </>
  );
}
