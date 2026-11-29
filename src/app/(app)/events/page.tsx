import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listEvents } from "@/lib/queries";
import { EVENT_STATUS_LABEL } from "@/lib/labels";
import { Badge, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Events" };

export default async function EventsPage() {
  await requireUser();
  const events = await listEvents();
  return (
    <>
      <PageHeader
        title="Events"
        description="Every quarterly event, past and present. Past venues are excluded from future recommendations unless you allow a revisit."
        actions={
          <button className="btn-primary" disabled title="Available in Phase 2">
            Plan a new event
          </button>
        }
      />
      {events.length === 0 ? (
        <EmptyState title="No events yet" />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface md:block">
            <table className="table-basic">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Quarter</th>
                  <th>Venue</th>
                  <th>People</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link href={`/events/${e.id}`} className="font-medium text-accent hover:underline">
                        {e.name}
                      </Link>
                    </td>
                    <td>{e.quarter && e.year ? `${e.quarter} ${e.year}` : "—"}</td>
                    <td>{e.venueName ?? <span className="text-muted">Not chosen</span>}</td>
                    <td className="tabular-nums">{e.headcount ?? "—"}</td>
                    <td>
                      <Badge tone={e.status === "completed" ? "good" : "accent"}>{EVENT_STATUS_LABEL[e.status]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">
            {events.map((e) => (
              <li key={e.id}>
                <Link href={`/events/${e.id}`} className="block rounded-xl border border-border bg-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">{e.name}</span>
                    <Badge tone={e.status === "completed" ? "good" : "accent"}>{EVENT_STATUS_LABEL[e.status]}</Badge>
                  </div>
                  <div className="mt-1 text-sm text-muted">
                    {[e.venueName, e.headcount ? `${e.headcount} people` : null].filter(Boolean).join(" · ")}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-4 text-sm text-muted">Adding and editing past events (with costs and feedback) arrives in Phase 1.</p>
    </>
  );
}
