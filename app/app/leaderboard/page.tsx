import type { Metadata } from "next";
import { CoinsIcon, TrophyIcon } from "@phosphor-icons/react/ssr";

import { publicApiFetchOrNull } from "@/lib/api";
import { SurfaceModeTabLink, SurfaceModeTabs } from "@/components/surface-mode-tabs";
import {
  arrayValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
  type PublicCollection,
} from "@/lib/contracts";

import { AccountLeaderboardClient } from "./account-leaderboard-client";
import { RewardContributorLeaderboard } from "./reward-contributor-leaderboard";
import styles from "./leaderboard.module.css";

export const revalidate = 30;
export const metadata: Metadata = { title: "Leaderboard" };

const PAGE_SIZE = 20;

export default async function AccountLeaderboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ layout?: string; page?: string; q?: string; track?: string }>;
}) {
  const routeQuery = await searchParams;
  const page = positiveInt(routeQuery?.page, 1);
  const query = (routeQuery?.q ?? "").trim().slice(0, 120);
  const layout = routeQuery?.layout === "cards" ? "cards" : "list";
  const track = routeQuery?.track === "rewards" ? "rewards" : "source";
  const payload = track === "source"
    ? await publicApiFetchOrNull<PublicCollection & {
        metrics?: JsonObject;
        windowDays?: number;
      }>(
        `/api/public/v1/source-alpha?view=leaderboard&page=${page}&pageSize=${PAGE_SIZE}${query ? `&q=${encodeURIComponent(query)}` : ""}`,
        { timeoutMs: 8_000 },
      )
    : null;
  const rewardPayload = track === "rewards"
    ? await publicApiFetchOrNull<JsonObject>("/api/public/v1/rewards", { timeoutMs: 8_000 })
    : null;
  const metrics = objectValue(payload?.metrics);
  const callerSources = numberValue(metrics.callerSources) ?? (payload ? payload.items.length : null);
  const contributors = arrayValue(rewardPayload?.contributors);
  const rewardAvailable = textValue(rewardPayload?.availability) === "available";
  const rewardObserved = contributors.reduce((total, row) => total + (numberValue(objectValue(row).observedCount) ?? 0), 0);
  const rewardPaid = contributors.reduce((total, row) => total + (numberValue(objectValue(row).paidCount) ?? 0), 0);
  const rewardLamports = contributors.reduce((total, row) => total + (numberValue(objectValue(row).paidLamports) ?? 0), 0);
  const rewardToken = objectValue(rewardPayload?.token);


  return (
    <div className={`page-content account-leaderboard-page ${styles.page}`}>
      <header className={styles.commandHeader}>
        <div className={styles.commandCopy}>
          <h1>{track === "source" ? <>Account <em>leaderboard</em></> : <>DALPHA <em>contributors</em></>}</h1>
          <p>{track === "source" ? "See which callers found tokens early and how their calls played out. Scores and ranks appear once an account has enough outcomes to compare." : "Ranked by reward-program activity. Call results are ranked separately in Source Alpha."}</p>
        </div>
        <div aria-label="Leaderboard summary" className={`${styles.summaryRail} ${track === "source" ? styles.summaryRailSource : ""}`}>
          {track === "source" ? <>
            <span><small>Monitored X</small><strong>{displayNumber(metrics.monitoredSources)}</strong></span>
            <span><small>Lifetime calls</small><strong>{displayNumber(metrics.eligibleCalls)}</strong></span>
            <span><small>Callers shown</small><strong>{displayNumber(callerSources)}</strong></span>
            <span><small>Rated accounts</small><strong>{displayNumber(metrics.fullyRatedSources)}</strong></span>
          </> : <>
            <span><small>Program</small><strong>{rewardAvailable ? textValue(rewardToken.ticker, "DALPHA") : "—"}</strong></span>
            <span><small>Contributors</small><strong>{rewardAvailable ? displayNumber(contributors.length) : "—"}</strong></span>
            <span><small>Observed</small><strong>{rewardAvailable ? displayNumber(rewardObserved) : "—"}</strong></span>
            <span><small>Paid items</small><strong>{rewardAvailable ? displayNumber(rewardPaid) : "—"}</strong></span>
            <span><small>Paid SOL</small><strong>{rewardAvailable ? formatSol(rewardLamports) : "—"}</strong></span>
            <span><small>Freshness</small><strong>{rewardAvailable ? textValue(rewardPayload?.freshness, "unknown") : "—"}</strong></span>
          </>}
        </div>
        <SurfaceModeTabs ariaLabel="Leaderboard track" className={styles.trackTabs}>
          <SurfaceModeTabLink active={track === "source"} href={leaderboardTrackHref("source", query, layout)} icon={<TrophyIcon aria-hidden="true" size={17} />} label="Source Alpha" note="Call results" />
          <SurfaceModeTabLink active={track === "rewards"} href={leaderboardTrackHref("rewards", query, layout)} icon={<CoinsIcon aria-hidden="true" size={17} />} label="DALPHA Contributors" note="Contributions" />
        </SurfaceModeTabs>
      </header>
      {track === "source"
        ? <AccountLeaderboardClient initialLayout={layout} initialQuery={query} payload={payload} />
        : <RewardContributorLeaderboard payload={rewardPayload} />}
    </div>
  );
}

function leaderboardTrackHref(track: "source" | "rewards", query: string, layout: "list" | "cards") {
  const search = new URLSearchParams();
  if (track === "rewards") search.set("track", "rewards");
  if (track === "source" && query) search.set("q", query);
  if (track === "source" && layout === "cards") search.set("layout", "cards");
  const suffix = search.toString();
  return suffix ? `/leaderboard?${suffix}` : "/leaderboard";
}

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function displayNumber(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(number);
}

function formatSol(lamports: number) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(lamports / 1_000_000_000)} SOL`;
}
