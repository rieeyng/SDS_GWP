import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Star, Trash2 } from "lucide-react";
import { canEdit, requireUser } from "@/lib/auth";
import { getEvent, venueOptions } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { deleteDecision, deleteExpense, deleteFeedback } from "@/app/actions/events";
import { EVENT_STATUS_LABEL, EVENT_STEPS, currentStepIndex } from "@/lib/labels";
import { formatAed } from "@/lib/calc/money";
import { round2, utilizationPercent } from "@/lib/calc/budget";
import { Badge, Card, Money, PageHeader, Stat, cn } from "@/components/ui";
import { EventForm } from "../event-form";
import { DecisionForm, ExpenseForm, FeedbackForm } from "./forms";
import { loadPlanning } from "@/lib/planning";
import { PlanningWorkspace } from "./planning/workspace";

const RECORD_STATUSES = ["completed", "archived", "cancelled"];

const CATEGORY_LABEL: Record<string, string> = { venue: "Venue", food: "Food & drinks", activity: "Activity", transport: "Transport", other: "Other" };
const DECISION_LABEL: Record<string, string> = { selected: "Chosen", rejected: "Rejected", shortlisted: "Shortlisted", note: "Note" };

function DeleteButton({ action, id, eventId, label }: { action: (f: FormData) => Promise<void>; id: string; eventId: string; label: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="eventId" value={eventId} />
      <button className="btn-ghost px-2 py-1" aria-label={label} title={label}><Trash2 size={14} aria-hidden /></button>
    </form>
  );
}

export default async function EventWorkspace({ params, searchParams }: PageProps<"/events/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;

  // Events still being planned open in the planning workspace (requirements, research, comparison).
  const planning = await loadPlanning(id);
  if (!planning) notFound();
  if (!RECORD_STATUSES.includes(planning.event.status)) {
    const t = sp.tab;
    const tab = t === "research" || t === "requirements" || t === "compare" ? t : planning.options.length ? "compare" : "research";
    return <PlanningWorkspace data={planning} tab={tab} editable={canEdit(user)} created={!!sp.created} more={!!sp.more} />;
  }

  const [data, opts, settings] = await Promise.all([getEvent(id), venueOptions(), getSettings()]);
  if (!data) notFound();
  const { event, venue, expenses, feedback, decisions } = data;
  const editable = canEdit(user);
  const step = currentStepIndex(event.status);
  const done = event.status === "completed" || event.status === "archived";

  const sum = (k: "estimatedAed" | "actualAed") => {
    const vals = expenses.map((x) => x[k]).filter((n): n is number => n != null);
    return vals.length ? round2(vals.reduce((a, b) => a + b, 0)) : null;
  };
  const estimated = sum("estimatedAed");
  const actual = sum("actualAed");
  const budgetAed = event.budgetPerPersonUsd != null && event.headcount ? round2(event.budgetPerPersonUsd * settings.usdToAed * event.headcount) : null;
  const rated = feedback.filter((f) => f.rating != null);
  const avgRating = rated.length ? rated.reduce((a, f) => a + (f.rating ?? 0), 0) / rated.length : null;
  const wouldReturn = feedback.filter((f) => f.wouldReturn != null);

  return (
    <>
      <Link href="/events" className="text-sm text-muted hover:text-text">← Events</Link>
      {sp.created && <p role="status" className="mt-3 rounded-lg bg-good-soft px-3 py-2 text-sm text-good">Event recorded. Add its costs, feedback and decisions below.</p>}
      <PageHeader
        title={event.name}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={done ? "good" : event.status === "cancelled" ? "bad" : "accent"}>{EVENT_STATUS_LABEL[event.status]}</Badge>
            {event.quarter && event.year && <span>{event.quarter} {event.year}</span>}
            {event.eventDate && <span>· {event.eventDate}</span>}
          </span>
        }
      />

      {!done && event.status !== "cancelled" && (
        <nav aria-label="Planning progress" className="mb-6 overflow-x-auto">
          <ol className="flex min-w-max gap-2">
            {EVENT_STEPS.map((s, i) => {
              const complete = i < step;
              const current = i === step;
              return (
                <li key={s.key} aria-current={current ? "step" : undefined} className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm", complete && "border-good/30 bg-good-soft text-good", current && "border-accent bg-accent-soft font-medium text-accent", !complete && !current && "border-border bg-surface text-muted")}>
                  <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-xs", complete ? "bg-good text-white" : current ? "bg-accent text-white" : "bg-surface-2")}>
                    {complete ? <Check size={12} aria-hidden /> : i + 1}
                  </span>
                  {s.label}
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Summary" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
            <Stat label="Venue">{venue ? <Link className="text-accent hover:underline" href={`/venues/${venue.id}`}>{venue.name}</Link> : <span className="text-muted">Not recorded</span>}</Stat>
            <Stat label="Participants">{event.headcount ?? <span className="text-muted">—</span>}</Stat>
            <Stat label="Actual cost" hint={actual != null && event.headcount ? `${formatAed(actual / event.headcount)} per person` : undefined}>
              {actual != null ? <Money aed={actual} usdToAed={settings.usdToAed} /> : <span className="text-muted">Not recorded</span>}
            </Stat>
            <Stat label="Team rating" hint={wouldReturn.length ? `${wouldReturn.filter((f) => f.wouldReturn).length} of ${wouldReturn.length} would go again` : undefined}>
              {avgRating != null ? <span className="inline-flex items-center gap-1 font-semibold"><Star size={16} className="text-warn" aria-hidden />{avgRating.toFixed(1)}<span className="text-xs font-normal text-muted">({rated.length})</span></span> : <span className="text-muted">No ratings</span>}
            </Stat>
          </div>
          {(event.activityDescription || event.activityCategories.length > 0) && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              {event.activityCategories.map((c) => <Badge key={c} tone="info">{c}</Badge>)}
              {event.activityDescription && <span>{event.activityDescription}</span>}
            </div>
          )}
          {event.notes && <p className="mt-3 text-sm text-muted">{event.notes}</p>}
        </Card>
        <Card title="Company memory">
          {venue ? (
            venue.excludeFromRecommendations ? (
              <p className="text-sm"><Badge tone="warn">Excluded</Badge> <span className="text-muted">{venue.name} won&apos;t be recommended again unless you allow a revisit on the venue page.</span></p>
            ) : (
              <p className="text-sm"><Badge tone="good">Available</Badge> <span className="text-muted">{venue.name} can still be recommended.</span></p>
            )
          ) : (
            <p className="text-sm text-muted">No venue recorded, so nothing is excluded.</p>
          )}
        </Card>
      </div>

      {/* Costs */}
      <Card title="Costs" className="mt-4">
        {expenses.length === 0 ? (
          <p className="text-sm text-muted">No costs recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-basic">
              <thead>
                <tr><th>Category</th><th>Description</th><th className="text-right">Estimated</th><th className="text-right">Actual</th>{editable && <th className="w-10"><span className="sr-only">Remove</span></th>}</tr>
              </thead>
              <tbody>
                {expenses.map((x) => (
                  <tr key={x.id}>
                    <td>{CATEGORY_LABEL[x.category]}</td>
                    <td>{x.description ?? <span className="text-muted">—</span>}</td>
                    <td className="text-right whitespace-nowrap tabular-nums">{formatAed(x.estimatedAed)}</td>
                    <td className="text-right whitespace-nowrap tabular-nums">{formatAed(x.actualAed)}</td>
                    {editable && <td><DeleteButton action={deleteExpense} id={x.id} eventId={event.id} label="Remove this cost" /></td>}
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td colSpan={2}>Total</td>
                  <td className="text-right whitespace-nowrap tabular-nums">{formatAed(estimated)}</td>
                  <td className="text-right whitespace-nowrap tabular-nums">{formatAed(actual)}</td>
                  {editable && <td />}
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {budgetAed != null && actual != null && (
          <p className={cn("mt-3 text-sm", actual > budgetAed ? "text-bad" : "text-muted")}>
            Budget {formatAed(budgetAed)} (USD {event.budgetPerPersonUsd} × {event.headcount} people) · {utilizationPercent(actual, budgetAed)}% used
            {actual > budgetAed ? ` · over by ${formatAed(actual - budgetAed)}` : ` · ${formatAed(budgetAed - actual)} left`}
          </p>
        )}
        {editable && <div className="mt-4"><ExpenseForm eventId={event.id} /></div>}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Team feedback">
          {feedback.length === 0 ? (
            <p className="text-sm text-muted">No feedback recorded yet.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {feedback.map((f) => (
                <li key={f.id} className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {f.rating != null && <Badge tone="warn">★ {f.rating}/5</Badge>}
                      {f.wouldReturn != null && <Badge tone={f.wouldReturn ? "good" : "neutral"}>{f.wouldReturn ? "Would go again" : "Wouldn't go again"}</Badge>}
                      {f.respondent && <span className="text-muted">{f.respondent}</span>}
                    </div>
                    {f.comments && <p className="mt-1">{f.comments}</p>}
                  </div>
                  {editable && <DeleteButton action={deleteFeedback} id={f.id} eventId={event.id} label="Remove this feedback" />}
                </li>
              ))}
            </ul>
          )}
          {editable && <div className="mt-4"><FeedbackForm eventId={event.id} /></div>}
        </Card>

        <Card title="Why this was chosen (or not)">
          {decisions.length === 0 ? (
            <p className="text-sm text-muted">No decisions recorded yet.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {decisions.map(({ d, venueName, by }) => (
                <li key={d.id} className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={d.decision === "selected" ? "good" : d.decision === "rejected" ? "bad" : "neutral"}>{DECISION_LABEL[d.decision] ?? d.decision}</Badge>
                      {venueName && <span className="font-medium">{venueName}</span>}
                      {by && <span className="text-xs text-muted">by {by}</span>}
                    </div>
                    {d.reason && <p className="mt-1">{d.reason}</p>}
                  </div>
                  {editable && <DeleteButton action={deleteDecision} id={d.id} eventId={event.id} label="Remove this decision" />}
                </li>
              ))}
            </ul>
          )}
          {editable && <div className="mt-4"><DecisionForm eventId={event.id} venueOptions={opts} defaultVenueId={venue?.id} /></div>}
        </Card>
      </div>

      <Card title={editable ? "Edit event details" : "Event details"} className="mt-4">
        <EventForm v={event} venueOptions={opts} excludeDefault={venue?.excludeFromRecommendations ?? false} canEdit={editable} />
      </Card>
    </>
  );
}
