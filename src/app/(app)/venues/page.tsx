import { requireUser } from "@/lib/auth";
import { listVenues } from "@/lib/queries";
import { Badge, ComingInPhase, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Venues" };

export default async function VenuesPage() {
  await requireUser();
  const venues = await listVenues();
  return (
    <>
      <PageHeader
        title="Venue library"
        description="Every venue the team has used or considered, stored once and reused across years."
      />
      {venues.length === 0 ? (
        <EmptyState title="No venues yet" />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {venues.map((v) => (
            <li key={v.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{v.name}</div>
                  <div className="text-sm text-muted">{[v.type, v.brand, v.area].filter(Boolean).join(" · ")}</div>
                </div>
                {v.excludeFromRecommendations && <Badge tone="warn" title="Won't be recommended again unless you allow a revisit">Excluded</Badge>}
              </div>
              {v.usedIn.length > 0 && <p className="mt-3 text-sm">Used for: {v.usedIn.join(", ")}</p>}
              <p className="mt-2 text-xs text-muted">Address, contacts and capacity: not recorded yet.</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <ComingInPhase
          phase="Phase 1"
          title="Manage venues"
          points={["Add and edit venues with address, contacts and capacity", "Search and filter the library", "Turn the exclusion on or off per venue"]}
        />
      </div>
    </>
  );
}
