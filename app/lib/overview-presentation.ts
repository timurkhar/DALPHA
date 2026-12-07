import { objectValue, type JsonObject } from "@/lib/contracts";

// public_overview_read marks normalized social evidence fresh for two hours.
// Recheck its clocks: a persisted payload can outlive its stored "fresh" flag.
// Other counters have no independent freshness verdict in this DTO; they stay static.
export function overviewSocialIsFresh(overview: JsonObject | null, now = Date.now()): boolean {
  if (objectValue(overview?.state).freshness !== "fresh") return false;
  return [overview?.generated_at, overview?.data_through].every((value) => {
    const timestamp = overviewSnapshotTime(value);
    if (!timestamp) return false;
    const age = now - Date.parse(timestamp.iso);
    return age >= 0 && age <= 2 * 60 * 60 * 1_000;
  });
}

export function overviewSnapshotTime(value: unknown): { iso: string; label: string } | null {
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return {
    iso: date.toISOString(),
    label: `${new Intl.DateTimeFormat("en-GB", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
      hourCycle: "h23", timeZone: "UTC",
    }).format(date)} UTC`,
  };
}
