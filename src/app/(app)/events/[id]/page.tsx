import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getEvent } from "@/lib/queries";
import { EVENT_STATUS_LABEL, EVENT_STEPS, currentStepIndex } from "@/lib/labels";
import { Badge, Card, ComingInPhase, PageHeader, Stat, cn } from "@/components/ui";

export default async function EventWorkspace({ params }: PageProps<"/events/[id]">) {
  await requireUser();
  const { id } = await params;
  const row = await getEvent(id);
  if (!row) notFound();
  const { event, venue } = row;
  const step = currentStepIndex(event.status);
  const done = event.status === "completed" || event.status === "archived";

  return (
    <>
      <Link href="/events" className="text-sm text-muted hover:text-text">← Events</Link>
      <PageHeader
        title={event.name}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={done ? "good" : "accent"}>{EVENT_STATUS_LABEL[event.status]}</Badge>
            {event.quarter && event.year && <span>{event.quarter} {event.year}</span>}
          </span>
        }
      />

      {/* Progress stepper: one step per stage of planning */}
      <nav aria-label="Planning progress" className="mb-6 overflow-x-auto">
        <ol className="flex min-w-max gap-2">
          {EVENT_STEPS.map((s, i) => {
            const complete = i < step;
            const current = i === step;
            return (
              <li
                key={s.key}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                  complete && "border-good/30 bg-good-soft text-good",
                  current && "border-accent bg-accent-soft font-medium text-accent",
                  !complete && !current && "border-border bg-surface text-muted"
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full text-xs",
                    complete ? "bg-good text-white dark:text-[#0d1117]" : current ? "bg-accent text-white dark:text-[#0d1117]" : "bg-surface-2"
                  )}
                >
                  {complete ? <Check size={12} aria-hidden /> : i + 1}
                </span>
                {s.label}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Summary" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3">
            <Stat label="Venue">{venue ? <Link className="text-accent hover:underline" href="/venues">{venue.name}</Link> : "Not chosen"}</Stat>
            <Stat label="Participants">{event.headcount ?? "—"}</Stat>
            <Stat label="Date">{event.preferredDate ?? <span className="text-muted">Not recorded</span>}</Stat>
          </div>
          {event.notes && <p className="mt-4 text-sm text-muted">{event.notes}</p>}
        </Card>
        <Card title="Company memory">
          {venue?.excludeFromRecommendations ? (
            <p className="text-sm">
              <Badge tone="warn">Excluded</Badge>{" "}
              <span className="text-muted">{venue.name} won&apos;t be recommended again unless you allow a revisit.</span>
            </p>
          ) : (
            <p className="text-sm text-muted">No exclusions from this event.</p>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {done ? (
          <ComingInPhase
            phase="Phase 1"
            title="Complete this event's record"
            points={["Add the date, activity and actual costs", "Record team feedback and ratings", "Note why this venue was chosen"]}
          />
        ) : (
          <ComingInPhase
            phase={EVENT_STEPS[Math.max(step, 0)]?.phase ?? "a later phase"}
            title={`${EVENT_STEPS[Math.max(step, 0)]?.label ?? "Next step"} tools`}
            points={["Each step unlocks as its phase is built"]}
          />
        )}
      </div>
    </>
  );
}
