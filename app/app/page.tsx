import Link from "next/link";

import {
  CorpusGrowthChart,
  type CorpusGrowthPoint,
  type CorpusGrowthValues,
} from "@/components/corpus-growth-chart";
import {
  LiveProcessingMotion,
  type LiveProcessingMotionVariant,
} from "@/components/live-processing-motion";
import { PublicChannelActions } from "@/components/public-site-links";
import { publicApiFetchOrNull } from "@/lib/api";
import { overviewSocialIsFresh } from "@/lib/overview-presentation";
import {
  arrayValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

export const revalidate = 30;

const productRoutes = [
  ["REWARDS", "Community Rewards", "View contributions and reward status.", "/rewards"],
  ["SIGNALS", "Feed", "See the latest signals and updates.", "/feed"],
  ["TOKENS", "Hot Motion", "Find tokens gaining attention across covered sources.", "/hot-motion"],
  ["NARRATIVES", "Social Radar", "Follow narratives and themes as they emerge.", "/social-radar"],
  ["RELATIONSHIPS", "Intelligence Graph", "Explore the entities and evidence links DALPHA has mapped.", "/intelligence-graph"],
  ["HYPOTHESES", "Alpha Threads", "Follow developing research threads and their supporting evidence.", "/alpha-threads"],
  ["REPUTATION", "Leaderboard", "Compare callers and their results.", "/leaderboard"],
  ["ON-CHAIN", "Token Board", "Check token activity, holders and flow.", "/token-board"],
  ["ENTITIES", "Wallets", "Search labeled wallets and the evidence connected to them.", "/wallets"],
  ["GUIDE", "How DALPHA works", "See how posts become verified calls, research and public updates.", "/docs#system-flow"],
] as const;

export default async function OverviewPage() {
  const [overview, rewards] = await Promise.all([
    publicApiFetchOrNull<JsonObject>("/api/public/v1/overview?window=24h", { timeoutMs: 15_000 }),
    publicApiFetchOrNull<JsonObject>("/api/public/v1/rewards", { staleIfErrorSeconds: 120, timeoutMs: 3_000 }),
  ]);
  const coverage = objectValue(overview?.coverage);
  const brain = objectValue(overview?.brain_proof);
  const state = objectValue(overview?.state);
  const growthSeries = parseCorpusGrowth(overview);
  const socialFresh = overviewSocialIsFresh(overview);
  const accountsLive = socialFresh && state.coverage === "live" && isPositiveCount(coverage.accounts_live);
  const postsLive = socialFresh && isPositiveCount(coverage.posts_processed_window);
  const communityAvailableLamports = numberValue(rewards?.communityAvailableLamports);
  const rewardPoolLamports = communityAvailableLamports ?? numberValue(rewards?.observedWalletBalanceLamports);
  const rewardFreshness = communityAvailableLamports !== null
    ? textValue(rewards?.freshness)
    : textValue(rewards?.observedWalletFreshness);
  const rewardLive = rewardPoolLamports !== null && rewardFreshness === "fresh";

  return (
    <div className="public-beta-home">
      <section aria-labelledby="public-system-title" className="public-system-field">
        <header className="public-system-header">
          <div>
            <h1 id="public-system-title">DALPHA&apos;s cognitive map</h1>
            <p>See what DALPHA is observing, connecting and remembering across the trenches.</p>
          </div>
          {!overview ? <div className="public-system-read-state">Data unavailable</div> : null}
        </header>

        <div aria-label="DALPHA measured coverage" className="public-proof-grid">
          <PublicProofCell href="/rewards" label="Reward Pool" live={rewardLive} motion="wave" note={communityAvailableLamports !== null ? rewardPoolUsd(rewards) : `Last finalized balance · ${rewardFreshness ?? "unknown"}`} reward value={formatSolLamports(rewardPoolLamports)} window="Open Community Rewards" />
          <PublicProofCell href="/feed" label="Accounts monitored" live={accountsLive} motion="wave" note="Active source coverage" value={formatMaybeCount(coverage.accounts_monitored ?? coverage.accounts_live)} window="Explore account activity" />
          <PublicProofCell href="/feed" label="Posts collected" live={postsLive} motion="wave" note={activityNote(coverage.posts_processed_window, "new post collected in 24h", "new posts collected in 24h")} value={formatMaybeCount(coverage.posts_processed_total)} window="Open the evidence feed" />
          <PublicProofCell href="/token-board" label="Tokens identified" motion="wave" note={activityNote(coverage.tokens_new_window, "token observed in 24h", "tokens observed in 24h")} value={formatMaybeCount(coverage.tokens_resolved_total)} window="Explore token activity" />
          <PublicProofCell href="/social-radar" label="Knowledge entities" motion="wave" note={activityNote(brain.knowledge_entities_window, "new entity mapped in 24h", "new entities mapped in 24h")} value={formatMaybeCount(brain.knowledge_entities)} window="Explore the knowledge map" />
          <PublicProofCell hideOnCompact href="/journal-brain" label="DALPHA memory" motion="wave" note={activityNote(brain.memory_episodes_window, "memory added in 24h", "memories added in 24h")} value={formatMaybeCount(brain.memory_episodes)} window="Explore public readings in Journal Brain" />
          <PublicProofCell href="/wallets" label="Wallets observed" motion="wave" note={walletUniverseNote(coverage.wallets_labeled, coverage.wallets_indexed)} value={formatMaybeCount(coverage.wallets_observed ?? coverage.wallets_indexed ?? overview?.wallet_count)} window="Search wallets" />
        </div>

        <section aria-label="Accumulated DALPHA activity" className="public-activity-panel">
          <CorpusGrowthChart motionPreference="on" series={growthSeries} />
        </section>

        <div className="public-product-map">
          <div className="public-product-routes">
            {productRoutes.map(([eyebrow, title, note, href]) => (
              <Link data-guide={title === "How DALPHA works" || undefined} data-live={(href === "/rewards" && rewardLive) || undefined} data-reward={href === "/rewards" || undefined} href={href} key={href}>
                <span>{eyebrow}</span>
                <strong>{title}</strong>
                <small>{note}</small>
                <em aria-hidden="true">Explore</em>
              </Link>
            ))}
          </div>
          <PublicChannelActions />
        </div>
      </section>
    </div>
  );
}

function PublicProofCell({ hideOnCompact = false, href, label, live = false, motion, note, reward = false, value, window }: { hideOnCompact?: boolean; href: string; label: string; live?: boolean; motion: LiveProcessingMotionVariant; note: string; reward?: boolean; value: string; window: string }) {
  return <Link className="public-proof-cell" data-compact-hidden={hideOnCompact || undefined} data-live={live} data-reward={reward || undefined} href={href} title={window}><span className="public-proof-heading"><span>{label}</span>{live ? <LiveProcessingMotion motionPreference="on" variant={motion} /> : null}</span><strong>{value}</strong><small>{note}</small></Link>;
}

function formatMaybeCount(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value)
    ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value)
    : "—";
}

function isPositiveCount(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function activityNote(value: unknown, singular: string, plural: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Recent activity not measured";
  return `${formatMaybeCount(value)} ${value === 1 ? singular : plural}`;
}

function formatSolLamports(value: number | null): string {
  if (value === null) return "— SOL";
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value / 1_000_000_000)} SOL`;
}

function rewardPoolUsd(rewards: JsonObject | null): string {
  const usd = numberValue(rewards?.communityAvailableUsd);
  if (usd === null) return "— USD";
  return `${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(usd)} USD`;
}

function walletUniverseNote(labeled: unknown, linked: unknown): string {
  const parts: string[] = [];
  if (typeof labeled === "number" && Number.isFinite(labeled)) parts.push(`${formatMaybeCount(labeled)} Labeled wallets`);
  if (typeof linked === "number" && Number.isFinite(linked)) parts.push(`${formatMaybeCount(linked)} Linked in DALPHA`);
  return parts.length ? parts.join(" · ") : "PF wallet-intelligence universe";
}

function numericOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function corpusValues(row: JsonObject): CorpusGrowthValues {
  return {
    accounts: numericOrNull(row.accounts),
    posts: numericOrNull(row.posts),
    tokens: numericOrNull(row.tokens),
    relationships: numericOrNull(row.relationships),
    signals: numericOrNull(row.signals),
  };
}

function parseCorpusGrowth(overview: JsonObject | null): CorpusGrowthPoint[] {
  const coverage = objectValue(overview?.coverage);
  const currentAccounts = numericOrNull(coverage.accounts_monitored ?? coverage.accounts_live);
  const additions = new Map(
    arrayValue(overview?.daily_activity_series)
      .map((row) => [textValue(row.date), corpusValues(row)] as const)
      .filter(([date]) => date),
  );
  const rows = arrayValue(overview?.activity_series);
  const latestStoredAccounts = numericOrNull(rows.at(-1)?.accounts);
  const accountHistoryIsCurrent = currentAccounts === null || latestStoredAccounts === currentAccounts;
  return rows.map((row) => {
    const date = textValue(row.date);
    const total = corpusValues(row);
    const added = additions.get(date) ?? corpusValues({});
    if (!accountHistoryIsCurrent && currentAccounts !== null) {
      total.accounts = currentAccounts;
      added.accounts = null;
    }
    return {
      date,
      total,
      added,
      accountsEstimated: !accountHistoryIsCurrent || row.accounts_estimated === true,
    };
  }).filter((row) => row.date);
}
