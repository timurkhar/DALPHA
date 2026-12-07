import type { Metadata } from "next";

import { publicApiFetchResult } from "@/lib/api";
import type { JsonObject } from "@/lib/contracts";

import { CommunityRewards } from "./community-rewards";

export const revalidate = 30;
export const metadata: Metadata = {
  title: "Community Rewards",
  description: "DALPHA community reward accounting, contribution queue and finalized Solana payouts.",
};

export default async function CommunityRewardsPage() {
  const result = await publicApiFetchResult<JsonObject>("/api/public/v1/rewards", {
    revalidateSeconds: 30,
    staleIfErrorSeconds: 120,
    timeoutMs: 8_000,
  });
  return <CommunityRewards payload={result.state === "ok" ? result.data : null} />;
}
