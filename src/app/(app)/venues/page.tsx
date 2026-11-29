import Link from "next/link";
import { Plus, Search, Star } from "lucide-react";
import { canEdit, requireUser } from "@/lib/auth";
import { listVenues } from "@/lib/queries";
import { Badge, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Venues" };

export default async function VenuesPage({ searchParams }: PageProps<"/venues">) {
  const user = await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const filters = { q: str("q"), show: str("show") || "all", sort: str("sort") || "name" };
  const venues = await listVenues(filters);
  const filtered = !!filters.q || filters.show !== "all";

  return (
    <>
      <PageHeader
        title="Venue library"
        description="Every venue the team has used or considered, stored once and reused across years. Excluded venues are left out of recommendations."
        actions={canEdit(user) && <Link href="/venues/new" className="btn-primary"><Plus size={16} aria-hidden /> Add venue</Link>}
      />

      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" role="search">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="q" className="sr-only">Search venues</label>
          <input id="q" name="q" defaultValue={filters.q} placeholder="Search name, area, type or brand" className="input pl-9" />
        </div>
        <label className="sr-only" htmlFor="show">Show</label>
        <select id="show" name="show" defaultValue={filters.show} className="input sm:w-auto">
          <option value="all">All venues</option>
          <option value="available">Can be recommended</option>
          <option value="excluded">Excluded</option>
        </select>
        <label className="sr-only" htmlFor="sort">Sort</label>
        <select id="sort" name="sort" defaultValue={filters.sort} className="input sm:w-auto">
          <option value="name">Sort: name</option>
          <option value="rating">Sort: team rating</option>
          <option value="recent">Sort: recently added</option>
        </select>
        <button className="btn-secondary">Apply</button>
      </form>

      {venues.length === 0 ? (
        <EmptyState
          title={filtered ? "No venues match" : "No venues yet"}
          action={filtered ? <Link href="/venues" className="btn-secondary">Clear filters</Link> : undefined}
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">{venues.length} venue{venues.length === 1 ? "" : "s"}</p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {venues.map((v) => (
              <li key={v.id}>
                <Link href={`/venues/${v.id}`} className="block h-full rounded-xl border border-border bg-surface p-4 transition hover:border-accent">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">{v.name}</div>
                      <div className="truncate text-sm text-muted">{[v.type, v.brand, v.area].filter(Boolean).join(" · ") || "No details yet"}</div>
                    </div>
                    {v.excludeFromRecommendations ? <Badge tone="warn">Excluded</Badge> : <Badge tone="good">Available</Badge>}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    {v.teamRating != null && (
                      <span className="inline-flex items-center gap-1" title="Average team feedback rating">
                        <Star size={14} className="text-warn" aria-hidden /> {v.teamRating.toFixed(1)} team ({v.teamRatingCount})
                      </span>
                    )}
                    {v.usedIn.length > 0 && <span className="text-muted">Used {v.usedIn.map((u) => (u.quarter && u.year ? `${u.quarter} ${u.year}` : u.name)).join(", ")}</span>}
                    {v.capacityMax != null && <span className="text-muted">Up to {v.capacityMax} people</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
