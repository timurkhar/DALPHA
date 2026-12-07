/**
 * The list and cursor rules of the live feed, kept free of React so they can be
 * checked without a browser (`e2e/live-feed-pages.test.mjs`). `live-public-feed.tsx`
 * owns the state; these functions decide what one page read does to it.
 */

type FeedRecord = Record<string, unknown>;

/** Newest first, one row per key; a row in `primary` wins over the same key in `secondary`. */
export function mergeFeedItems<T extends FeedRecord>(
  primary: readonly T[],
  secondary: readonly T[],
  keyOf: (item: T) => string,
): T[] {
  const merged = new Map<string, T>();
  for (const item of [...primary, ...secondary]) {
    const key = keyOf(item);
    if (key && !merged.has(key)) merged.set(key, item);
  }
  return [...merged.values()].sort((left, right) => timestamp(right) - timestamp(left));
}

/**
 * The pagination after a poll read. Once "Load older" has fetched an older
 * page, the poll only refreshes the newest window, so it must not rewind the
 * cursor: the next "Load older" continues from the oldest row already shown.
 */
export function feedPaginationAfterPoll(
  current: FeedRecord,
  polled: FeedRecord,
  olderLoaded: boolean,
): FeedRecord {
  return olderLoaded ? { ...polled, nextCursor: current.nextCursor } : polled;
}

/**
 * An older-page read belongs to the scope generation it started in. Switching
 * scope starts a new generation, so a response that arrives afterwards (even
 * if the user switched back to the same scope) is dropped instead of merging
 * the earlier scope's rows and cursor into the current list.
 */
export function isStaleOlderPage(requestedGeneration: number, activeGeneration: number): boolean {
  return requestedGeneration !== activeGeneration;
}

function timestamp(item: FeedRecord): number {
  const value = text(item.eventAt) || text(item.publishedAt);
  const parsed = value ? new Date(value).getTime() : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "";
}
