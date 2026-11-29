/**
 * Builds the key used to recognise the same venue when it is found again
 * (e.g. "Andaz Dubai The Palm" vs "ANDAZ Dubai – The Palm").
 */
export function venueDedupeKey(name: string, area?: string | null) {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\b(the|by|hotel|dubai|llc)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  return [norm(name), area ? norm(area) : ""].filter(Boolean).join("|");
}
