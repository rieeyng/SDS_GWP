/**
 * OpenStreetMap search (free, no key).
 * Builds Overpass queries for each activity type and turns the results into
 * places. Everything returned is real map data with a link back to its source.
 * OpenStreetMap rarely has prices, capacity or email — those show "Ask supplier".
 */

export type OsmFilter = { key: string; value: string; label: string };

export const CATEGORY_FILTERS: Record<string, OsmFilter[]> = {
  "Restaurants & dining": [{ key: "amenity", value: "restaurant", label: "Restaurant" }],
  "Team building": [
    { key: "leisure", value: "escape_game", label: "Escape room" },
    { key: "leisure", value: "bowling_alley", label: "Bowling" },
    { key: "amenity", value: "karaoke_box", label: "Karaoke" },
  ],
  Indoor: [
    { key: "leisure", value: "escape_game", label: "Escape room" },
    { key: "leisure", value: "bowling_alley", label: "Bowling" },
    { key: "leisure", value: "trampoline_park", label: "Trampoline park" },
    { key: "leisure", value: "amusement_arcade", label: "Arcade" },
  ],
  Outdoor: [
    { key: "leisure", value: "beach_resort", label: "Beach club" },
    { key: "leisure", value: "park", label: "Park" },
  ],
  "Sports & recreation": [
    { key: "leisure", value: "sports_centre", label: "Sports centre" },
    { key: "leisure", value: "ice_rink", label: "Ice rink" },
    { key: "sport", value: "karting", label: "Karting" },
  ],
  "Workshops & learning": [
    { key: "amenity", value: "arts_centre", label: "Arts centre" },
    { key: "tourism", value: "museum", label: "Museum" },
  ],
  Adventure: [
    { key: "leisure", value: "water_park", label: "Water park" },
    { key: "sport", value: "climbing", label: "Climbing" },
    { key: "leisure", value: "trampoline_park", label: "Trampoline park" },
  ],
  "Entertainment & leisure": [
    { key: "amenity", value: "cinema", label: "Cinema" },
    { key: "amenity", value: "theatre", label: "Theatre" },
    { key: "tourism", value: "theme_park", label: "Theme park" },
  ],
  "Private event spaces": [
    { key: "amenity", value: "events_venue", label: "Event venue" },
    { key: "amenity", value: "conference_centre", label: "Conference centre" },
  ],
};

/** Overpass servers, tried in order (the second is a public mirror). */
export const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

/** One small query per filter keeps each request fast and within server limits. */
export function filtersFor(categories: string[]) {
  const seen = new Map<string, { filter: OsmFilter; categories: string[] }>();
  for (const c of categories) {
    for (const f of CATEGORY_FILTERS[c] ?? []) {
      const k = `${f.key}=${f.value}`;
      const e = seen.get(k) ?? { filter: f, categories: [] };
      e.categories.push(c);
      seen.set(k, e);
    }
  }
  return [...seen.values()];
}

/** Safe for use inside an Overpass regex: letters, digits, spaces, dashes only. */
const cleanTag = (s: string) => s.toLowerCase().replace(/[^a-z0-9 _-]/g, "").trim().replace(/\s+/g, "_");

export function buildQuery(f: OsmFilter, lat: number, lng: number, radiusKm: number, limit = 120, cuisine?: string | null) {
  const r = Math.round(Math.min(Math.max(radiusKm, 0.5), 25) * 1000);
  const c = cuisine ? cleanTag(cuisine.split(",")[0]) : "";
  // Cuisine values are lower-case and may be lists ("arab;lebanese"); an anchored match keeps the query fast.
  const extra = c ? `["cuisine"~"(^|;)${c}($|;)"]` : "";
  return `[out:json][timeout:25];nwr["${f.key}"="${f.value}"]["name"]${extra}(around:${r},${lat.toFixed(6)},${lng.toFixed(6)});out center tags ${limit};`;
}

/** The map filter a place was found with (from its kind label). */
export function filterForKind(kind: string): OsmFilter | null {
  for (const list of Object.values(CATEGORY_FILTERS)) for (const f of list) if (f.label === kind) return f;
  return null;
}

/** How a place is described for "More like this" (matches the venue "type" saved in the library). */
export const descriptorOf = (p: Pick<Place, "kind" | "cuisine">) => (p.cuisine ? `${p.kind} (${p.cuisine})` : p.kind);

export type OsmElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

export type Place = {
  osmId: string; // e.g. "node/123"
  osmUrl: string;
  name: string;
  kind: string;
  categories: string[];
  lat: number;
  lng: number;
  address: string | null;
  area: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  cuisine: string | null;
  openingHours: string | null;
  capacity: number | null;
};

const first = (t: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) if (t[k]?.trim()) return t[k].trim();
  return null;
};

function cleanUrl(u: string | null) {
  if (!u) return null;
  const s = u.split(";")[0].trim();
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    return new URL(withScheme).toString();
  } catch {
    return null;
  }
}

export function parseElements(els: OsmElement[], filter: OsmFilter, categories: string[]): Place[] {
  const out: Place[] = [];
  for (const e of els) {
    const t = e.tags ?? {};
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    const name = first(t, "name:en", "name");
    if (!name || lat == null || lng == null) continue;
    const street = [first(t, "addr:housenumber"), first(t, "addr:street", "addr:street:en")].filter(Boolean).join(" ");
    const area = first(t, "addr:suburb", "addr:quarter", "addr:place", "addr:district");
    const address = [first(t, "addr:housename"), street || null, area, first(t, "addr:city:en", "addr:city")].filter(Boolean).join(", ") || null;
    const cap = Number(first(t, "capacity"));
    out.push({
      osmId: `${e.type}/${e.id}`,
      osmUrl: `https://www.openstreetmap.org/${e.type}/${e.id}`,
      name,
      kind: filter.label,
      categories,
      lat,
      lng,
      address,
      area,
      phone: first(t, "contact:phone", "phone", "contact:mobile")?.split(";")[0].trim() ?? null,
      website: cleanUrl(first(t, "contact:website", "website", "url")),
      email: first(t, "contact:email", "email")?.split(";")[0].trim() ?? null,
      cuisine: first(t, "cuisine")?.replace(/_/g, " ").replace(/;/g, ", ") ?? null,
      openingHours: first(t, "opening_hours"),
      capacity: Number.isFinite(cap) && cap > 0 ? cap : null,
    });
  }
  return out;
}

/** Merges results from several queries (same place found for two activity types). */
export function mergePlaces(lists: Place[][]): Place[] {
  const map = new Map<string, Place>();
  for (const p of lists.flat()) {
    const prev = map.get(p.osmId);
    if (prev) prev.categories = [...new Set([...prev.categories, ...p.categories])];
    else map.set(p.osmId, { ...p, categories: [...p.categories] });
  }
  return [...map.values()];
}
