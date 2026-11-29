import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Phone, Mail, Star } from "lucide-react";
import { canEdit, requireUser } from "@/lib/auth";
import { getVenue } from "@/lib/queries";
import { setVenueExcluded } from "@/app/actions/venues";
import { EVENT_STATUS_LABEL } from "@/lib/labels";
import { Badge, Card, PageHeader, SourceBadge, Stat } from "@/components/ui";
import { VenueForm } from "../venue-form";

export default async function VenuePage({ params, searchParams }: PageProps<"/venues/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const data = await getVenue(id);
  if (!data) notFound();
  const { venue: v, events, feedback, decisions, teamRating, teamRatingCount } = data;
  const editable = canEdit(user);

  return (
    <>
      <Link href="/venues" className="text-sm text-muted hover:text-text">← Venues</Link>
      {sp.created && <p role="status" className="mt-3 rounded-lg bg-good-soft px-3 py-2 text-sm text-good">Venue added to the library.</p>}
      <PageHeader
        title={v.name}
        description={[v.type, v.brand, v.area].filter(Boolean).join(" · ") || undefined}
        actions={
          editable && (
            <form action={setVenueExcluded}>
              <input type="hidden" name="id" value={v.id} />
              <input type="hidden" name="exclude" value={v.excludeFromRecommendations ? "0" : "1"} />
              <button className="btn-secondary">{v.excludeFromRecommendations ? "Allow in recommendations" : "Exclude from recommendations"}</button>
            </form>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="At a glance" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3">
            <Stat label="Recommendations">
              {v.excludeFromRecommendations ? <Badge tone="warn">Excluded</Badge> : <Badge tone="good">Can be recommended</Badge>}
            </Stat>
            <Stat label="Team rating">
              {teamRating != null ? (
                <span className="inline-flex items-center gap-1 font-semibold"><Star size={16} className="text-warn" aria-hidden />{teamRating.toFixed(1)} <span className="text-xs font-normal text-muted">from {teamRatingCount}</span></span>
              ) : (
                <span className="text-muted">No feedback yet</span>
              )}
            </Stat>
            <Stat label="Group size">
              {v.capacityMin != null || v.capacityMax != null ? (
                <span>{v.capacityMin ?? "?"}–{v.capacityMax ?? "?"} people</span>
              ) : (
                <SourceBadge kind="ask" />
              )}
            </Stat>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            {v.website && <a href={v.website} target="_blank" rel="noopener noreferrer" className="btn-secondary"><ExternalLink size={14} aria-hidden /> Website</a>}
            {v.phone && <a href={`tel:${v.phone}`} className="btn-secondary"><Phone size={14} aria-hidden /> {v.phone}</a>}
            {v.email && <a href={`mailto:${v.email}`} className="btn-secondary"><Mail size={14} aria-hidden /> {v.email}</a>}
            {!v.website && !v.phone && !v.email && <span className="text-muted">No contact details yet <SourceBadge kind="ask" /></span>}
          </div>
        </Card>
        <Card title="History with the team">
          {events.length === 0 ? (
            <p className="text-sm text-muted">Not used for an event yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {events.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2">
                  <Link href={`/events/${e.id}`} className="text-accent hover:underline">{e.name}</Link>
                  <Badge tone={e.status === "completed" ? "good" : "accent"}>{EVENT_STATUS_LABEL[e.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {(feedback.length > 0 || decisions.length > 0) && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {feedback.length > 0 && (
            <Card title="Team feedback">
              <ul className="space-y-3 text-sm">
                {feedback.map(({ f, eventName }) => (
                  <li key={f.id}>
                    <div className="flex items-center gap-2">
                      {f.rating != null && <Badge tone="warn">★ {f.rating}/5</Badge>}
                      <span className="text-muted">{[f.respondent, eventName].filter(Boolean).join(" · ")}</span>
                    </div>
                    {f.comments && <p className="mt-1">{f.comments}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {decisions.length > 0 && (
            <Card title="Decisions">
              <ul className="space-y-3 text-sm">
                {decisions.map(({ d, eventName }) => (
                  <li key={d.id}>
                    <Badge tone={d.decision === "selected" ? "good" : d.decision === "rejected" ? "bad" : "neutral"}>{d.decision}</Badge>{" "}
                    <span className="text-muted">{eventName}</span>
                    {d.reason && <p className="mt-1">{d.reason}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      <Card title={editable ? "Edit details" : "Details"} className="mt-4">
        <VenueForm v={v} canEdit={editable} />
      </Card>
    </>
  );
}
