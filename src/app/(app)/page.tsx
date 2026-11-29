import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, CircleDot } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { dashboardCounts, listEvents } from "@/lib/queries";
import { activeEvent } from "@/lib/planning";
import { summarizeBudget } from "@/lib/calc/budget";
import { maxRoadKmForFare } from "@/lib/calc/fare";
import { EVENT_STATUS_LABEL } from "@/lib/labels";
import { Badge, Card, Money, PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "Dashboard" };

const PHASES = [
  { name: "Phase 0", label: "App shell, settings, logins", status: "done" },
  { name: "Phase 1", label: "Company memory & event history", status: "done" },
  { name: "Phase 2", label: "Requirements, budget & ranking", status: "done" },
  { name: "Phase 3", label: "Real venue research", status: "done" },
  { name: "Phase 4", label: "Email drafts & supplier quotes", status: "current" },
  { name: "Phase 5", label: "Team poll", status: "later" },
  { name: "Phase 6", label: "Booking, close-out & reports", status: "later" },
] as const;

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const [settings, counts, events, sp, planning] = await Promise.all([getSettings(), dashboardCounts(), listEvents(), searchParams, activeEvent()]);
  const budget = summarizeBudget({
    headcount: settings.defaultHeadcount,
    budgetPerPersonUsd: settings.budgetPerPersonUsd,
    usdToAed: settings.usdToAed,
    taxiFareOneWayAed: settings.taxiLimitOneWayAed,
    peoplePerTaxi: settings.peoplePerTaxi,
    returnTripReimbursed: settings.returnTripReimbursed,
  });
  const reachKm = maxRoadKmForFare(settings.taxiLimitOneWayAed, settings);
  const past = events.filter((e) => e.status === "completed");

  const todos: { text: string; href: string; done: boolean }[] = [
    { text: "Confirm the office location on the map", href: "/settings#office", done: settings.officeLocationConfirmed },
    { text: "Review company defaults (budget, taxi limit, weights)", href: "/settings", done: false },
    { text: "Add colleagues who will help organize", href: "/users", done: counts.activeUsers > 1 },
    { text: "Add older events (record one, or import from Excel)", href: "/events/import", done: past.length > 1 },
  ];

  return (
    <>
      {sp.denied && (
        <p role="alert" className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          Your role doesn&apos;t have access to that page.
        </p>
      )}
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} description="Plan the quarterly team event: budget, venues, team vote and booking, in one place." />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Current event" className="lg:col-span-2">
          {planning ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-medium">{planning.event.name}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                  <Badge tone="accent">{EVENT_STATUS_LABEL[planning.event.status]}</Badge>
                  <span>{planning.options} option{planning.options === 1 ? "" : "s"} · {planning.shortlisted} shortlisted</span>
                  {planning.event.preferredDate && <span>· {planning.event.preferredDate}</span>}
                </div>
              </div>
              <Link href={`/events/${planning.event.id}`} className="btn-primary">Continue planning</Link>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium">No event in planning yet</p>
                <p className="text-sm text-muted">Start the next quarter: requirements, research and a ranked comparison.</p>
              </div>
              {user.role === "viewer" ? null : <Link href="/events/plan" className="btn-primary">Plan a new event</Link>}
            </div>
          )}
        </Card>

        <Card title="To do">
          <ul className="space-y-2 text-sm">
            {todos.map((t) => (
              <li key={t.text}>
                <Link href={t.href} className="flex items-start gap-2 hover:text-accent">
                  {t.done ? (
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-good" aria-label="Done" />
                  ) : (
                    <Circle size={16} className="mt-0.5 shrink-0 text-muted" aria-label="To do" />
                  )}
                  <span className={t.done ? "text-muted line-through" : ""}>{t.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Default budget" className="lg:col-span-2" action={<Link href="/budget" className="text-sm text-accent">Calculator →</Link>}>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
            <Stat label={`Total for ${settings.defaultHeadcount} people`}>
              <Money aed={budget.totalBudgetAed} usdToAed={settings.usdToAed} />
            </Stat>
            <Stat label="Per person">
              <Money aed={budget.perPersonAed} usdToAed={settings.usdToAed} />
            </Stat>
            <Stat label="Taxi reserve (max)" hint={`${budget.taxis} taxis × AED ${settings.taxiLimitOneWayAed} × ${budget.tripsPerTaxi}`}>
              <Money aed={budget.transportAed} usdToAed={settings.usdToAed} />
            </Stat>
            <Stat label="Left per person for venue">
              <Money aed={budget.remainingPerPersonAed} usdToAed={settings.usdToAed} />
            </Stat>
          </div>
          <p className="mt-4 text-xs text-muted">
            AED {settings.taxiLimitOneWayAed} one way covers about {reachKm.toFixed(1)} km of road in free-flowing traffic.
            Venues further than that are flagged.
          </p>
        </Card>

        <Card title="Company memory" action={<Link href="/events" className="text-sm text-accent">Events →</Link>}>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Past events">
              <span className="text-2xl font-semibold">{past.length}</span>
            </Stat>
            <Stat label="Venues excluded">
              <span className="text-2xl font-semibold">{counts.excludedVenues}</span>
            </Stat>
          </div>
          {past[0] && (
            <p className="mt-4 text-sm text-muted">
              Last: <span className="text-text">{past[0].name}</span>
              {past[0].venueName ? ` at ${past[0].venueName}` : ""}
              {past[0].headcount ? `, ${past[0].headcount} people` : ""}.
            </p>
          )}
        </Card>

        <Card title="Build progress" className="lg:col-span-3">
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PHASES.map((p) => (
              <li key={p.name} className="flex items-start gap-2 text-sm">
                {p.status === "done" ? (
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-good" aria-label="Done" />
                ) : p.status === "current" ? (
                  <CircleDot size={16} className="mt-0.5 shrink-0 text-accent" aria-label="Next" />
                ) : (
                  <Circle size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden />
                )}
                <span>
                  <span className={p.status === "current" ? "font-medium text-accent" : "font-medium"}>{p.name}</span>
                  <span className="block text-muted">{p.label}</span>
                </span>
              </li>
            ))}
          </ol>
          <Link href="/events" className="mt-4 inline-flex items-center gap-1 text-sm text-accent">
            See event history <ArrowRight size={14} aria-hidden />
          </Link>
        </Card>
      </div>
    </>
  );
}
