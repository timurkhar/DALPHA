import type { Metadata } from "next";

import { publicApiFetchResult } from "@/lib/api";
import { objectValue, textValue, type PublicCollection } from "@/lib/contracts";

import { LivePublicFeed } from "./live-public-feed";

export const revalidate = 30;
export const metadata: Metadata = { title: "Feed" };

const INITIAL_FEED_LIMIT = 12;

export default async function FeedPage({
  searchParams,
}: {
  searchParams?: Promise<{ scope?: string }>;
}) {
  const query = await searchParams;
  const initialScope = query?.scope === "dalpha" ? "dalpha" : "all";
  const result = await publicApiFetchResult<PublicCollection>(
    `/api/public/v1/feed?limit=${INITIAL_FEED_LIMIT}&scope=${initialScope}`,
    { revalidateSeconds: 0, timeoutMs: 8_000 },
  );
  const payload = result.state === "ok" ? result.data : null;
  return (
    <LivePublicFeed
      initialGeneratedAt={textValue(payload?.dataAsOf, textValue(payload?.generatedAt))}
      initialItems={payload?.items ?? []}
      initialOnline={result.state === "ok" && result.freshness !== "stale"}
      initialPagination={objectValue(payload?.pagination)}
      initialStats={objectValue(payload?.stats)}
      initialScope={initialScope}
    />
  );
}
