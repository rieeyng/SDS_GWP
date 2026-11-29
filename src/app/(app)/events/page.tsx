import Link from "next/link";
import { FileSpreadsheet, Plus, Search, Star } from "lucide-react";
import { canEdit, requireUser } from "@/lib/auth";
import { eventYears, listEvents } from "@/lib/queries";
import { EVENT_STATUS_LABEL } from "@/lib/labels";
import { formatAed } from "@/lib/calc/money";
import { Badge, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Events" };

const statusTone = (s: string) => (s === "completed" ? "good" : s === "cancelled" ? "bad" : s === "archived" ? "neutral" : "accent");

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  const user = await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const filters = { q: str("q"), year: str("year"), status: str("status") };
  const [events, years] = await Promise.all([listEvents(filters), eventYears()]);
  const filtered = Object.values(filters).some(Boolean);
  const per = (cost: number | null, hc: number | null) => (cost != null && hc ? cost / hc : null);

  return (
    <>
      <PageHeader
        title="Events"
        description="Every quarterly event, past and present. Venues the team has used are left out of future recommendations unless you allow a revisit."
        actions={
          canEdit(user) && (
            <>
              <Link href="/events/import" className="btn-secondary"><FileSpreadsheet size={16} aria-hidden /> Import from Excel</Link>
              <Link href="/events/new" className="btn-secondary"><Plus size={16} aria-hidden /> Record a past event</Link>
              <button className="btn-primary" disabled title="Available in Phase 2">Plan a new event</button>
            </>
          )
        }
      />

      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" role="search">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="q" className="sr-only">Search events</label>
          <input id="q" name="q" defaultValue={filters.q} placeholder="Search event, venue, area or activity" className="input pl-9" />
        </div>
        <label htmlFor="year" className="sr-only">Year</label>
        <select id="year" name="year" defaultValue={filters.year} className="input sm:w-auto">
          <option value="">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <label htmlFor="status" className="sr-only">Status</label>
        <select id="status" name="status" defaultValue={filters.status} className="input sm:w-auto">
          <option value="">All statuses</option>
          <option value="past">Past (completed)</option>
          <option value="active">In planning</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button className="btn-secondary">Apply</button>
      </form>

      {events.length === 0 ? (
        <EmptyState
          title={filtered ? "No events match" : "No events yet"}
          action={filtered ? <Link href="/events" className="btn-secondary">Clear filters</Link> : undefined}
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface md:block">
            <table className="table-basic">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>When</th>
                  <th>Venue</th>
                  <th className="text-right">People</th>
                  <th className="text-right">Actual cost</th>
                  <th className="text-right">Per person</th>
                  <th>Team rating</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const cost = e.actualCostAed == null ? null : Number(e.actualCostAed);
                  return (
                    <tr key={e.id}>
                      <td>
                        <Link href={`/events/${e.id}`} className="font-medium text-accent hover:underline">{e.name}</Link>
                        {e.activityDescription && <div className="text-xs text-muted">{e.activityDescription}</div>}
                      </td>
                      <td className="whitespace-nowrap">{e.quarter && e.year ? `${e.quarter} ${e.year}` : "—"}{e.eventDate && <div className="text-xs text-muted">{e.eventDate}</div>}</td>
                      <td>{e.venueName ?? <span className="text-muted">—</span>}</td>
                      <td className="text-right tabular-nums">{e.headcount ?? "—"}</td>
                      <td className="text-right whitespace-nowrap tabular-nums">{cost == null ? <span className="text-muted">—</span> : formatAed(cost, { decimals: 0 })}</td>
                      <td className="text-right whitespace-nowrap tabular-nums">{per(cost, e.headcount) == null ? <span className="text-muted">—</span> : formatAed(per(cost, e.headcount), { decimals: 0 })}</td>
                      <td>{e.avgRating == null ? <span className="text-muted">—</span> : <span className="inline-flex items-center gap-1"><Star size={14} className="text-warn" aria-hidden />{Number(e.avgRating).toFixed(1)}</span>}</td>
                      <td><Badge tone={statusTone(e.status)}>{EVENT_STATUS_LABEL[e.status]}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">
            {events.map((e) => {
              const cost = e.actualCostAed == null ? null : Number(e.actualCostAed);
              return (
                <li key={e.id}>
                  <Link href={`/events/${e.id}`} className="block rounded-xl border border-border bg-surface p-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium">{e.name}</span>
                      <Badge tone={statusTone(e.status)}>{EVENT_STATUS_LABEL[e.status]}</Badge>
                    </div>
                    <div className="mt-1 text-sm text-muted">
                      {[e.venueName, e.headcount ? `${e.headcount} people` : null, cost != null ? formatAed(cost, { decimals: 0 }) : null, e.avgRating != null ? `★ ${Number(e.avgRating).toFixed(1)}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
