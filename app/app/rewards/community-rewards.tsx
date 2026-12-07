"use client";

import { CaretDownIcon, MagnifyingGlassIcon, TelegramLogoIcon, XLogoIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { CopyTokenAddress } from "@/components/copy-token-address";
import { ProviderMark } from "@/components/product-ui/product-ui";
import { EntityAvatar } from "@/components/entity-avatar";
import { ResearchBrowserTime } from "@/components/research-browser-time";
import { SourceCoverageRail } from "@/components/source-coverage-rail";
import { SamplePaymentButton } from "./sample-payment-button";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";

import { currentRewardActivityRows, currentRewardRows, formatRewardCountdown, isCurrentEpochRow, outstandingRewardRows, rewardHistoryRows, resolveRewardEpochClock } from "./reward-epoch-clock";
import { RewardSignalCard, rewardStatusNote } from "./reward-signal-card";
import styles from "./rewards.module.css";

type View = "current" | "queue" | "payouts" | "contributors";

const LIVE_REWARD_REFRESH_MS = 10_000;

const previewPendingSignal: JsonObject = {
  signalId: "reward-social-preview-pending",
  eventAt: "2026-09-03T14:12:00Z",
  mint: "DALPHA_DEMO_CONTRACT_NOT_A_REAL_MINT",
  ticker: "DALPHA",
  name: "DALPHA · design fixture",
  source: { actorKey: "x:chainlens", handle: "chainlens", displayName: "Chain Lens", imageUrl: "/dalpha-mark.svg", platform: "x", sourceUrl: "https://social.example/chainlens/status/preview-pending" },
  evidence: { text: "Watching $DALPHA. The useful part is the traceable connection between the original post, its exact token and independently checked evidence." },
  postContext: { kind: "original" },
  marketStatus: "pending",
};

const previewPaidSignal: JsonObject = {
  signalId: "reward-social-preview-paid",
  eventAt: "2026-09-03T13:42:00Z",
  mint: "DALPHA_DEMO_CONTRACT_NOT_A_REAL_MINT",
  ticker: "DALPHA",
  name: "DALPHA · design fixture",
  source: { actorKey: "x:vectortrace", handle: "vectortrace", displayName: "Vector Trace", imageUrl: "/dalpha-mark.svg", platform: "x", sourceUrl: "https://social.example/vectortrace/status/preview-paid" },
  evidence: { text: "A source-by-source breakdown of $DALPHA with the contract, the original claims and the evidence that can be verified independently." },
  postContext: { kind: "original" },
  marketStatus: "pending",
};

const previewAddedSignal: JsonObject = {
  signalId: "reward-social-preview-added",
  eventAt: "2026-09-03T14:24:00Z",
  mint: "DALPHA_DEMO_CONTRACT_NOT_A_REAL_MINT",
  ticker: "DALPHA",
  name: "DALPHA · design fixture",
  source: { actorKey: "x:solresearcher", handle: "solresearcher", displayName: "Sol Researcher", imageUrl: "/dalpha-mark.svg", platform: "x", sourceUrl: "https://social.example/solresearcher/status/preview-added" },
  evidence: { text: "A newly projected test post appears in the active Reward review cycle as soon as the public payload includes its signal." },
  postContext: { kind: "original" },
  marketStatus: "pending",
};

const previewOutstandingSignal: JsonObject = {
  signalId: "reward-social-preview-outstanding",
  eventAt: "2026-09-03T14:05:00Z",
  mint: "DALPHA_DEMO_CONTRACT_NOT_A_REAL_MINT",
  ticker: "DALPHA",
  name: "DALPHA · design fixture",
  source: { actorKey: "x:earlierresearch", handle: "earlierresearch", displayName: "Earlier Research", platform: "x", sourceUrl: "https://social.example/earlierresearch/status/preview-outstanding" },
  evidence: { text: "A distinct research post received near the previous review window's close and still awaiting analysis." },
  postContext: { kind: "original" },
  marketStatus: "pending",
};

const previewPayload: JsonObject = {
  availability: "available",
  freshness: "fresh",
  programState: "active_shadow",
  dataAsOf: "2026-09-03T14:25:52Z",
  token: {
    chainRef: "solana:mainnet",
    mint: "DALPHA_DEMO_CONTRACT_NOT_A_REAL_MINT",
    ticker: "DALPHA",
    displayName: "DALPHA · design fixture",
  },
  fundMode: "simulation",
  simulatedFundLamports: 7_500_000_000,
  communityAvailableLamports: null,
  communityAvailableUsd: null,
  reserveLamports: null,
  rewardBudgetState: "simulation_preview",
  rewardBudgetPolicyVersion: "dalpha_reward_budget_projection_v1",
  protectedReserveLamports: 3_750_000_000,
  baseBudgetLamports: 2_137_500_000,
  impactBudgetLamports: 1_425_000_000,
  baseCarryLamports: 0,
  impactCarryLamports: 0,
  earnedLiabilityLamports: 53_666_667,
  finalizedLiabilityLamports: 53_666_667,
  committedLiabilityLamports: 53_666_667,
  readyForPayoutLamports: 0,
  walletPendingLamports: 53_666_667,
  paidLamports: 2_280_000_000,
  paidUsd: 381.54,
  uniquePaidActors: 64,
  currentEpochSummary: {
    status: "active",
    window_seconds: 900,
    epoch_number: 143,
    starts_at: "2026-09-03T14:20:00Z",
    ends_at: "2026-09-03T14:35:00Z",
    seconds_remaining: 548,
    observed_at: "2026-09-03T14:25:52Z",
    observedCount: 36,
    candidateCount: 18,
    heldCount: 5,
  },
  rewardPoolChange24hLamports: 1_840_000_000,
  rewardPoolChange24hUsd: 307.74,
  rewardPoolSeries: [
    { observedAt: "2026-09-02T08:00:00Z", availableLamports: 61_260_000_000 },
    { observedAt: "2026-09-02T14:00:00Z", availableLamports: 62_460_000_000 },
    { observedAt: "2026-09-02T20:00:00Z", availableLamports: 64_220_000_000 },
    { observedAt: "2026-09-03T02:00:00Z", availableLamports: 64_220_000_000 },
    { observedAt: "2026-09-03T08:00:00Z", availableLamports: 66_060_000_000 },
  ],
  queue: [
    { itemId: "preview-1", samplePost: true, epochNumber: 143, handle: "chainlens", imageUrl: "/dalpha-mark.svg", artifactKind: "original_thesis", platform: "X", stage: "observed", signal: previewPendingSignal },
    { itemId: "preview-2", samplePost: true, epochNumber: 143, handle: "solresearcher", imageUrl: "/dalpha-mark.svg", artifactKind: "research_correction", platform: "X", stage: "security_review", provisionalRewardLamports: 62_500_000, nextActionAt: "2026-09-03T14:30:00Z", signal: previewAddedSignal },
    { itemId: "preview-outstanding", samplePost: true, epochNumber: 142, handle: "earlierresearch", artifactKind: "original_thesis", platform: "X", stage: "evidence_building", signal: previewOutstandingSignal },
    { itemId: "preview-3", samplePost: true, epochNumber: 142, actorKey: "Alpha Assembly", imageUrl: "/dalpha-mark.svg", artifactKind: "community_explainer", platform: "Telegram", stage: "awaiting_wallet", baseRewardLamports: 41_666_667, impactRewardLamports: 12_000_000, impactRewardState: "observing" },
    { itemId: "preview-4", samplePost: true, candidateId: "preview-candidate-paid-1", epochNumber: 142, handle: "vectortrace", imageUrl: "/dalpha-mark.svg", artifactKind: "original_thesis", platform: "X", stage: "ready_for_payout", baseRewardLamports: 840_000_000, impactRewardLamports: 0, impactRewardState: "observing", signal: previewPaidSignal },
  ],
  transactions: [
    { paymentId: "preview-payment-1", candidateId: "preview-candidate-paid-1", epochId: "reward-epoch:142", epochNumber: 142, actorKey: "x:vectortrace", handle: "vectortrace", imageUrl: "/dalpha-mark.svg", paidLamports: 840_000_000, finalizedAt: "2026-09-03T14:18:00Z", transactionSignature: "5x9mPreviewQp2", stage: "paid", signal: previewPaidSignal },
    { paymentId: "preview-payment-2", samplePost: true, epochId: "reward-epoch:142", epochNumber: 142, actorKey: "x:chainbrief", imageUrl: "/dalpha-mark.svg", baseRewardLamports: 320_000_000, paidLamports: 320_000_000, finalizedAt: "2026-09-03T14:18:00Z", transactionSignature: "7Kt4PreviewLw8" },
    { paymentId: "preview-payment-3", samplePost: true, epochId: "reward-epoch:141", epochNumber: 141, actorKey: "Signal Guild", imageUrl: "/dalpha-mark.svg", baseRewardLamports: 1_120_000_000, paidLamports: 1_120_000_000, finalizedAt: "2026-09-02T21:40:00Z", transactionSignature: "3VNcPreviewfR1" },
  ],
  epochHistory: [
    { epochNumber: 142, authorCount: 2, authors: [{ actorKey: "x:vectortrace", handle: "vectortrace", imageUrl: "/dalpha-mark.svg" }, { actorKey: "x:chainbrief", handle: "chainbrief", imageUrl: "/dalpha-mark.svg" }], participantCount: 2, rewardCount: 2, allocatedLamports: 1_160_000_000, awaitingWalletCount: 0, readyForPayoutCount: 0, paidCount: 2, paidLamports: 1_160_000_000, status: "paid" },
    { epochNumber: 141, authorCount: 1, authors: [{ actorKey: "Signal Guild", imageUrl: "/dalpha-mark.svg" }], participantCount: 1, rewardCount: 1, allocatedLamports: 1_120_000_000, awaitingWalletCount: 0, readyForPayoutCount: 0, paidCount: 1, paidLamports: 1_120_000_000, status: "paid" },
    { epochNumber: 140, authorCount: 0, authors: [], participantCount: 0, rewardCount: 0, allocatedLamports: 0, awaitingWalletCount: 0, readyForPayoutCount: 0, paidCount: 0, paidLamports: 0, status: "empty" },
  ],
  contributors: [
    { actorKey: "x:vectortrace", handle: "vectortrace", imageUrl: "/dalpha-mark.svg", observedCount: 7, allocatedCount: 2, allocatedLamports: 840_000_000, awaitingWalletLamports: 0, paidCount: 2, paidLamports: 840_000_000 },
    { actorKey: "x:chainbrief", handle: "chainbrief", imageUrl: "/dalpha-mark.svg", observedCount: 5, allocatedCount: 1, allocatedLamports: 320_000_000, awaitingWalletLamports: 0, paidCount: 1, paidLamports: 320_000_000 },
    { actorKey: "Signal Guild", imageUrl: "/dalpha-mark.svg", observedCount: 4, allocatedCount: 1, allocatedLamports: 1_120_000_000, awaitingWalletLamports: 0, paidCount: 1, paidLamports: 1_120_000_000 },
  ],
};

export function CommunityRewards({ payload, preview = false }: { payload: JsonObject | null; preview?: boolean }) {
  const [view, setView] = useState<View>("current");
  const [query, setQuery] = useState("");
  const [localDataMode, setLocalDataMode] = useState<"auto" | "sample" | "live">("auto");
  const explanationRef = useRef<HTMLDialogElement>(null);
  const [livePayload, setLivePayload] = useState<JsonObject | null>(payload);
  useEffect(() => setLivePayload(payload), [payload]);
  useEffect(() => {
    if (preview) return;
    let disposed = false;
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/live/rewards", { cache: "no-store" });
        if (!response.ok) return;
        const next = await response.json() as JsonObject;
        if (!disposed) setLivePayload(next);
      } catch {
        // Preserve the last contract-valid projection while the read path recovers.
      }
    }
    const onVisibility = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    const initial = window.setTimeout(() => void refresh(), 1_000);
    const interval = window.setInterval(() => void refresh(), LIVE_REWARD_REFRESH_MS);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [preview]);
  const currentPayload = livePayload ?? payload;
  const availability = textValue(currentPayload?.availability);
  const bankAvailable = currentPayload !== null && availability === "available";
  const observerAvailable = currentPayload !== null && availability === "observer_available";
  const observedWalletFreshness = textValue(currentPayload?.observedWalletFreshness, "unknown");
  const online = bankAvailable || observerAvailable;
  const localPreview = process.env.NODE_ENV === "development" && (preview || localDataMode === "sample" || (localDataMode === "auto" && !online));
  const visiblePayload: JsonObject = localPreview ? previewPayload : online && currentPayload ? currentPayload : {};
  const simulatedFund = textValue(visiblePayload?.fundMode) === "simulation";
  // Live deposits update the observed wallet before the next epoch freezes its budget.
  // Simulation must keep its own balance even when a live wallet observation exists.
  const finalizedBankLamports = !simulatedFund && textValue(visiblePayload.observedWalletFreshness) === "fresh"
    ? numberValue(visiblePayload.observedWalletBalanceLamports ?? visiblePayload.communityAvailableLamports)
    : numberValue(visiblePayload.communityAvailableLamports ?? visiblePayload.observedWalletBalanceLamports);
  const simulatedFundLamports = numberValue(visiblePayload?.simulatedFundLamports);
  const simulatedBank = finalizedBankLamports === null && simulatedFund && simulatedFundLamports !== null;
  // Every money figure below is quoted in dollars from the one SOL/USD
  // observation the payload carries, and only while that observation is fresh.
  // A stale or missing rate leaves the dollar lines honest rather than quoting
  // an old price as if it were current.
  const solUsdQuote = objectValue(visiblePayload?.solUsdQuote);
  const solUsdPrice = textValue(solUsdQuote?.freshness) === "fresh" ? numberValue(solUsdQuote?.priceUsd) : null;
  const bankLamports = simulatedBank
    ? simulatedFundLamports
    : finalizedBankLamports;
  const bankUsd = lamportsUsd(bankLamports, null, solUsdPrice);
  const baseBudgetLamports = numberValue(visiblePayload?.baseBudgetLamports);
  const impactBudgetLamports = numberValue(visiblePayload?.impactBudgetLamports);
  const earnedLiabilityLamports = numberValue(visiblePayload?.earnedLiabilityLamports ?? visiblePayload?.committedLiabilityLamports);
  const paidLamports = numberValue(visiblePayload?.paidLamports);
  const rewardToken = objectValue(visiblePayload?.token);
  // Identity-only fallback: a prepared or paused program still has a known token,
  // so the X draft stays composable while the projection keeps reading unavailable.
  const programTokenHint = objectValue(currentPayload?.programTokenHint ?? visiblePayload?.programTokenHint);
  const heroToken = objectValue(currentPayload?.token ?? currentPayload?.programTokenHint);
  const heroMint = textValue(heroToken.mint);
  const heroTicker = textValue(heroToken.ticker).replace(/^\$+/, "");
  const createPostHref = rewardPostIntent(
    textValue(rewardToken.ticker) || textValue(programTokenHint.ticker),
    textValue(rewardToken.mint) || textValue(programTokenHint.mint),
  );
  const createTelegramPostHref = rewardTelegramShareIntent(
    textValue(rewardToken.ticker) || textValue(programTokenHint.ticker),
    textValue(rewardToken.mint) || textValue(programTokenHint.mint),
  );
  const epoch = objectValue(visiblePayload?.currentEpochSummary);
  const queue = arrayValue(visiblePayload?.queue);
  const transactions = arrayValue(visiblePayload?.transactions);
  const epochHistory = arrayValue(visiblePayload?.epochHistory);
  const contributors = arrayValue(visiblePayload?.contributors);
  const search = query.trim().toLowerCase();
  const filteredQueue = useMemo(() => queue.filter((item) => !search || searchable(item).includes(search)), [queue, search]);
  const filteredTransactions = useMemo(() => transactions.filter((item) => !search || searchable(item).includes(search)), [transactions, search]);
  const filteredContributors = useMemo(() => contributors.filter((item) => !search || searchable(item).includes(search)), [contributors, search]);
  const rewardStatus = useMemo(() => mergeRewardRows(filteredQueue, filteredTransactions), [filteredQueue, filteredTransactions]);
  const currentEpochNumber = numberValue(epoch.epoch_number);
  const currentQueue = currentRewardRows(queue).filter((row) => isCurrentEpochRow(row, currentEpochNumber));
  const rewardActivity = currentRewardActivityRows(currentQueue);
  const queueFallback = currentQueue.filter((row) => !Object.keys(objectValue(row.signal)).length);
  const outstandingQueue = outstandingRewardRows(queue, currentEpochNumber);
  const outstandingActivity = currentRewardActivityRows(outstandingQueue);
  const outstandingFallback = outstandingQueue.filter((row) => !Object.keys(objectValue(row.signal)).length);
  const completedQueue = rewardHistoryRows(filteredQueue, filteredTransactions);

  return (
    <main className={styles.page} data-availability={localPreview ? "preview" : online ? "available" : "unavailable"}>
      {process.env.NODE_ENV === "development" && !preview ? <div aria-label="Local Rewards data mode" className={styles.localSampleControl}>
        <span>LOCAL REVIEW</span>
        <strong>{localPreview ? "Example posts and amounts · no real payments" : online ? "Live Reward data" : "Local Reward connection unavailable"}</strong>
        <button aria-pressed={localPreview} onClick={() => { setLocalDataMode(localPreview ? "live" : "sample"); setView("queue"); setQuery(""); }} type="button">{localPreview ? "Show live data" : "Show example posts"}</button>
      </div> : null}
      <section className={styles.rewardField} aria-label="DALPHA Rewards">
      <section className={`${styles.panel} ${styles.communityHero}`}>
        <div>
          <h1>Share your thesis on DALPHA.<br /><span>Earn rewards for your content.</span></h1>
          <p>Your content can earn Base and additional Impact as its reach grows.</p>
          <div className={styles.heroActions}>
            <button className={`${styles.howRewardsWork} ${styles.heroAction}`} onClick={() => explanationRef.current?.showModal()} type="button">How rewards work</button>
            {heroMint ? <CopyTokenAddress address={heroMint} ariaLabel={`Copy token contract ${heroMint}`} className={styles.heroAction} label={`${heroTicker ? `$${heroTicker} · ` : ""}${shortAddress(heroMint)}`} showActionLabel={false} /> : null}
            {queue.length ? <div className={styles.sourceStack}>
              {queue.slice(0, 3).map((row, index) => callProvider(row) ? <NativeCallAvatar key={textValue(row.itemId, String(index))} className={styles.heroAvatar} imageUrl={textValue(row.imageUrl)} provider={callProvider(row)!} /> : <EntityAvatar key={textValue(row.itemId, String(index))} className={styles.heroAvatar} imageUrl={textValue(row.imageUrl) || null} label="W" seed={`reward:${textValue(row.actorKey) || textValue(row.handle)}`} shape="circle" />)}
              <span>{queue.slice(0, 3).length} recent contributors</span>
            </div> : null}
          </div>
        </div>
        <div className={styles.poolFeature}>
          <span className={styles.eyebrow}>{simulatedFund ? "SIMULATED REWARD BANK" : "REWARD BANK"}</span>
          <strong>{solNumber(bankLamports)} <small>SOL</small>{simulatedFund ? <em className={styles.simulatedChip} title="Simulated bank: the rehearsal fund minus simulated payouts. Not a finalized or transferable balance.">simulated</em> : null}{bankUsd === null ? null : <b className={styles.bankUsd} title={`At ${usd(solUsdPrice ?? 0)} per SOL`}>({usd(bankUsd)})</b>}</strong>
          <span className={numberValue(visiblePayload.rewardPoolChange24hLamports) === null ? styles.quiet : styles.positive}>{numberValue(visiblePayload.rewardPoolChange24hLamports) === null ? "24h balance change unavailable" : `${signedSolUsd(visiblePayload.rewardPoolChange24hLamports, null)} net bank change · 24h`}</span>
        </div>
        <HeroEpochClock epoch={epoch} freshness={textValue(epoch.freshness)} programState={textValue(visiblePayload.programState)} />
      </section>
      <section aria-label="Community reward statistics" className={styles.statsRail}>
        <BankStat label="Base rewards" value={sol(baseBudgetLamports)} usdValue={lamportsUsd(baseBudgetLamports, null, solUsdPrice)} note={rewardBudgetNote(visiblePayload, "Available for accepted posts")} positive />
        <BankStat label="Impact fund" value={sol(impactBudgetLamports)} usdValue={lamportsUsd(impactBudgetLamports, null, solUsdPrice)} note={rewardBudgetNote(visiblePayload, "For verified post growth")} positive />
        <BankStat label="Reserved earnings" value={sol(earnedLiabilityLamports)} usdValue={lamportsUsd(earnedLiabilityLamports, null, solUsdPrice)} note={simulationHandoffNote(visiblePayload)} />
        <BankStat label={simulatedFund ? "Paid out (simulated)" : "Paid out"} value={sol(paidLamports)} usdValue={lamportsUsd(paidLamports, null, solUsdPrice)} note={simulatedFund ? "Simulated settlement on the second VPS · no SOL was sent" : "Finalized and reconciled on Solana"} positive />
      </section>

      <EpochPanel epoch={epoch} freshness={textValue(epoch.freshness)} programState={textValue(visiblePayload.programState)} />

      <SourceCoverageRail xAction={{ href: createPostHref }} telegramAction={{ href: createTelegramPostHref }} />

      <section className={styles.activityWorkspace} aria-label="Reward activity workspace">
      <div className={styles.activityControls}>
      <nav aria-label="Community Rewards views" className={styles.tabs}>
        {(["current", "queue", "payouts", "contributors"] as View[]).map((item) => (
          <button aria-pressed={view === item} key={item} onClick={() => { setView(item); setQuery(""); }} type="button">
            {viewTitle(item)}{item === "queue" && rewardStatus.length ? <span>{rewardStatus.length}</span> : null}
          </button>
        ))}
      </nav>

      {view !== "current" ? <label className={styles.search}>
        <MagnifyingGlassIcon aria-hidden="true" size={15} />
        <input aria-label="Search Reward projection" onChange={(event) => setQuery(event.target.value.slice(0, 120))} placeholder="Search authors, posts, payments…" value={query} />
      </label> : null}
      </div>

      {view === "current" ? (
        <div className={styles.workspace}>
          {rewardActivity.length ? <section className={styles.rewardActivity} aria-label="Recent Reward activity">
            <header><div><span>REWARD ACTIVITY</span><h2>Posts moving through DALPHA Rewards</h2></div><small>Social evidence · reward status</small></header>
            <div className={styles.rewardCardList}>
              {rewardActivity.slice(0, 3).map((row, index) => <RewardSignalCard online={online && !localPreview} row={row} key={rewardActivityKey(row, index)} />)}
            </div>
          </section> : null}
          {/* With the review cycle lifted above the tabs, the current view still needs a body: fall back to the queue table and its own empty state. */}
          {queueFallback.length || (!rewardActivity.length && !outstandingQueue.length) ? <QueueTable compact online={online && !localPreview} rows={queueFallback.slice(0, 3)} /> : null}
          {outstandingQueue.length ? <section aria-label="Posts still in review" className={styles.rewardActivity}>
            <header><div><span>STILL IN REVIEW</span><h2>Posts awaiting a decision</h2></div><small>{display(outstandingQueue.length)} from prior or unassigned review cycles</small></header>
            {outstandingActivity.length ? <div className={styles.rewardCardList}>
              {outstandingActivity.map((row, index) => <RewardSignalCard online={online && !localPreview} row={row} key={rewardActivityKey(row, index)} />)}
            </div> : null}
            {outstandingFallback.length ? <QueueTable compact online={online && !localPreview} rows={outstandingFallback} /> : null}
          </section> : null}
        </div>
      ) : null}
      {view === "queue" ? <QueueTable currentEpochNumber={currentEpochNumber} online={online && !localPreview} rows={rewardStatus} /> : null}
      {view === "payouts" ? <div className={styles.workspace}><PayoutTable epochs={epochHistory} online={online && !localPreview} rows={completedQueue} simulated={simulatedFund} /></div> : null}
      {view === "contributors" ? <ContributorTable online={online && !localPreview} rows={filteredContributors} /> : null}
      </section>
      {simulatedFund ? <p className={styles.observation} role="status">{simulationObservation(visiblePayload)} · no real payment is sent</p> : bankAvailable ? null : <p className={styles.observation} role="status">{observerAvailable ? <>Wallet balance last verified <ResearchBrowserTime value={textValue(visiblePayload?.observedWalletAt)} /> · {observedWalletFreshness}</> : localPreview ? "Local preview · illustrative amounts and identities" : "Reward data is unavailable. Amounts and activity are not confirmed."}</p>}
      </section>
      <dialog aria-labelledby="reward-explanation-title" className={styles.rewardExplanation} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }} ref={explanationRef}>
        <div className={styles.explanationHeader}>
          <div><h2 id="reward-explanation-title">How rewards work</h2><a className={styles.explanationDocs} href="/docs" rel="noreferrer" target="_blank">Community Rewards guide</a></div>
          <button aria-label="Close reward explanation" onClick={() => explanationRef.current?.close()} type="button">×</button>
        </div>
        <p className={styles.explanationLead}>Community Rewards recognizes original content that helps people discover and understand DALPHA. The agent evaluates each contribution and follows its reach over time. Sign in with X on <Link href="/me">Your rewards</Link> to follow your posts, earnings and payment history.</p>
        <ol className={styles.explanationSteps}>
          <li><span>01</span><div><strong>Share what you know</strong><p>Share a useful find, explain a feature or create a video, image or guide from your DALPHA experience. Include the token address shown on this page so DALPHA can identify your contribution. The X and Telegram buttons prepare drafts; you choose what to publish.</p></div></li>
          <li><span>02</span><div><strong>Get your post discovered</strong><p>DALPHA finds publications through connected sources. To add a missed post or speed up review, open <Link href="/me">Your rewards</Link>, sign in with X, choose Submit a post and paste the URL of your own X post. You can also send the link in a DM to DALPHA's official X account. Both paths use the same assessment as automatically discovered content.</p></div></li>
          <li><span>03</span><div><strong>Initial reward: Base</strong><p>Base reflects the content's originality, relevance and usefulness, the author's audience and recent activity, and the available budget. The displayed amount is preliminary while the reward cycle is open. An accepted Base amount is fixed when the cycle closes.</p></div></li>
          <li><span>04</span><div><strong>Additional rewards: Impact</strong><p>Later measurements of your post's reach and engagement can add Impact rewards over time, within the program's budget and limits. Your Base reward remains part of your earnings when Impact is added.</p></div></li>
          <li><span>05</span><div><strong>Choose where to receive SOL</strong><p>Open <Link href="/me">Your rewards</Link>, sign in with X and save your public Solana payout address. You can also provide it in a DM to DALPHA's official agent, in your own post or in your reply to that post. No wallet connection or signature is needed. Your first confirmed address becomes active immediately. To change it, use Your rewards or the agent's DM; the standard wait is 24 hours and payments use your previous address until then.</p></div></li>
          <li><span>06</span><div><strong>Track earnings and payments</strong><p><Link href="/me">Your rewards</Link> brings your posts, earnings and payment updates together. Earnings stay reserved for you until your payout address is ready; smaller amounts continue accumulating until eligible for payout. Paid means the transfer has been finalized and confirmed on Solana.</p></div></li>
        </ol>
        <p className={styles.explanationFoot}>Rewards depend on the active program, supported sources and available budget. Publishing does not guarantee an allocation or payment.</p>
      </dialog>
    </main>
  );
}

// The caveat stays attached to the tile as a tooltip instead of a caption line,
// so the block keeps its meaning without a fourth text row per tile.
function BankStat({ label, value, usdValue, note, positive }: { label: string; value: string; usdValue?: number | null; note: string; positive?: boolean }) { return <article className={styles.stat} title={`${label} · ${note}`}><span>{label}</span><strong className={positive ? styles.positive : undefined}>{value}</strong>{usdValue === null || usdValue === undefined ? null : <small className={styles.bankUsd}>({usd(usdValue)})</small>}</article>; }
function rewardBudgetNote(payload: JsonObject, detail: string) {
  const state = textValue(payload.rewardBudgetState);
  if (state === "simulation_preview" || state === "simulation_checkpoint") return `${detail} · simulation`;
  if (state === "live_balance_shadow") return `${detail} · finalized balance`;
  return `${detail} · awaiting budget checkpoint`;
}
function simulationHandoffNote(payload: JsonObject) {
  const handoff = objectValue(payload.simulationHandoff);
  const status = textValue(handoff.status);
  if (status === "simulated") return `${display(handoff.recipientCount)} recipient${numberValue(handoff.recipientCount) === 1 ? "" : "s"} · Simulation passed`;
  if (status) return `${display(handoff.recipientCount)} recipient${numberValue(handoff.recipientCount) === 1 ? "" : "s"} · ${status}`;
  return `${sol(payload.walletPendingLamports)} awaiting wallet · not transferable`;
}
function simulationObservation(payload: JsonObject) {
  const handoff = objectValue(payload.simulationHandoff);
  const status = textValue(handoff.status);
  const proofId = textValue(handoff.simulationProofId);
  if (status === "simulated" && proofId.startsWith("onchain-receipt:")) return "Simulation complete · proof available";
  if (status) return "Simulation is being checked";
  return "Simulation mode · proof not available yet";
}
function solNumber(value: unknown) { const n = numberValue(value); return n === null ? "—" : new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 1_000_000_000); }
function shortAddress(value: string) { return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value; }

// Admission matches the program token's mint; the ticker is optional because a
// run may have no token name, so a draft needs only the mint.
function rewardDraftTemplate(ticker: string, mint: string): string | null {
  const cleanTicker = ticker.trim().replace(/^\$+/, "");
  const cleanMint = mint.trim();
  if (!cleanMint) return null;
  const head = cleanTicker ? `$${cleanTicker}\n${cleanMint}` : cleanMint;
  return `${head}\n\n[YOUR THESIS]`;
}

export function rewardPostIntent(ticker: string, mint: string): string | null {
  const template = rewardDraftTemplate(ticker, mint);
  return template ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(template)}` : null;
}

export function rewardTelegramShareIntent(ticker: string, mint: string): string | null {
  const template = rewardDraftTemplate(ticker, mint);
  if (!template) return null;
  const tokenUrl = `https://pump.fun/coin/${encodeURIComponent(mint.trim())}`;
  return `https://social.example/share/url?url=${encodeURIComponent(tokenUrl)}&text=${encodeURIComponent(template)}`;
}

function rewardActivityKey(row: JsonObject, index: number): string {
  return textValue(row.paymentId, textValue(row.itemId, `reward-activity-${index}`));
}

/**
 * The live review clock. Both the hero timer and the review strip read it, so
 * the same snapshot and the same tick drive every countdown on the page.
 */
function useRewardEpochClock(epoch: JsonObject, freshness: string, programState: string) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const windowSeconds = numberValue(epoch.window_seconds);
  const snapshotRemaining = numberValue(epoch.seconds_remaining);
  const status = textValue(epoch.status);
  const startsAt = textValue(epoch.starts_at);
  const endsAt = textValue(epoch.ends_at);
  const observedAt = textValue(epoch.observed_at);
  useEffect(() => {
    setElapsedSeconds(0);
    if (status !== "active" || freshness !== "fresh" || programState !== "active_shadow") return;
    const anchor = Date.now();
    const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - anchor) / 1_000)), 250);
    return () => window.clearInterval(timer);
  }, [endsAt, freshness, observedAt, programState, snapshotRemaining, status]);
  const clock = resolveRewardEpochClock({
    endsAt,
    freshness,
    observedAt,
    programState,
    secondsRemaining: snapshotRemaining,
    startsAt,
    status,
    windowSeconds,
  }, elapsedSeconds);
  return {
    clock,
    windowSeconds,
    epochNumber: numberValue(epoch.epoch_number),
    activeWindow: clock.state === "active" || clock.state === "elapsed",
  };
}

function HeroEpochClock({ epoch, freshness, programState }: { epoch: JsonObject; freshness: string; programState: string }) {
  const { activeWindow, clock, epochNumber, windowSeconds } = useRewardEpochClock(epoch, freshness, programState);
  return <div className={styles.heroClock}>
    <span className={styles.eyebrow}>{activeWindow && epochNumber !== null ? `EPOCH ${new Intl.NumberFormat("en-US").format(epochNumber)}` : "REVIEW EPOCH"}</span>
    <strong className={styles.epochCountdown} data-countdown-state={clock.state}>{formatRewardCountdown(clock.remainingSeconds)}<small>{clock.label}</small></strong>
    {activeWindow ? <small>{duration(windowSeconds)} review window</small> : null}
  </div>;
}

function EpochPanel({ epoch, freshness, programState }: { epoch: JsonObject; freshness: string; programState: string }) {
  const { activeWindow, clock, epochNumber, windowSeconds } = useRewardEpochClock(epoch, freshness, programState);
  return <section className={`${styles.panel} ${styles.epochPanel}`} aria-label="Current Reward review epoch" data-state={clock.state}>
    <div className={styles.epochHeading}><h2>{activeWindow && epochNumber !== null ? `Epoch ${new Intl.NumberFormat("en-US").format(epochNumber)}` : "Epoch unavailable"}</h2>{activeWindow ? <small>{duration(windowSeconds)} review window</small> : null}</div>
    <div aria-label="Epoch elapsed progress" aria-valuemax={100} aria-valuemin={0} aria-valuenow={clock.elapsedPercent} className={styles.epochProgress} role="progressbar"><span style={{ width: `${clock.elapsedPercent}%` }} /></div>
    <div className={styles.epochCounts} title="Counts are the loaded recent sample · not a payout promise. Allocation starts after evidence checks.">
      <span><strong>{display(epoch.observedCount)}</strong><small>Posts received</small></span>
      <span><strong>{display(epoch.candidateCount)}</strong><small>In review</small></span>
      <span><strong>{display(epoch.heldCount)}</strong><small>Review needed</small></span>
    </div>
  </section>;
}

function QueueTable({ compact = false, currentEpochNumber = null, online, rows }: { compact?: boolean; currentEpochNumber?: number | null; online: boolean; rows: JsonObject[] }) {
  const groups = compact ? [{ epochNumber: null, items: rows }] : groupRowsByEpochNumber(rows, currentEpochNumber);
  return <section className={styles.tablePanel}>
    <header><div><span>REWARD JOURNEY</span><h2>Reward status</h2></div></header>
    {rows.length > 0 ? <div className={`${styles.tableHead} ${styles.rewardStatusColumns}`}><span>Author</span><span>Post</span><span>Base reward</span><span>Impact earned</span><span>Status</span></div> : null}
    {rows.length ? groups.map((group) => <div className={styles.epochGroup} data-compact={compact || undefined} key={group.epochNumber ?? "epoch-unassigned"}>
      {!compact ? <div className={styles.epochDivider}><span>{group.epochNumber === null ? "Earlier posts without an attributable cycle" : `Epoch ${display(group.epochNumber)}`}</span></div> : null}
      {group.items.map((row, index) => <article className={`${styles.tableRow} ${styles.rewardStatusColumns}`} key={textValue(row.itemId, String(index))}>
        <AccountIdentity row={row} />
        <RewardPostLinks row={row} />
        <RewardAmount row={row} />
        <ImpactReward row={row} />
        <RewardStatusBadge row={row} />
      </article>)}
    </div>) : <EmptyRewardState title={online ? "No matching contributions" : "Contribution data unavailable"} detail={online ? "No contributions match this selection." : "No current contribution activity is confirmed."} />}
  </section>;
}

function PayoutTable({ epochs, online, rows, simulated = false }: { epochs: JsonObject[]; online: boolean; rows: JsonObject[]; simulated?: boolean }) {
  const visibleEpochs = epochs.filter((epoch) => {
    const epochNumber = numberValue(epoch.epochNumber);
    return rows.some((row) => numberValue(row.epochNumber) === epochNumber)
      || (numberValue(epoch.rewardCount) ?? 0) > 0
      || (numberValue(epoch.participantCount) ?? 0) > 0;
  });
  return <section aria-label="Completed Reward epochs" className={`${styles.tablePanel} ${styles.epochHistory}`}>
    <header><div><span>REWARD EPOCHS</span><h2>Epoch history</h2></div><small>Open an epoch to see its posts and rewards</small></header>
    {visibleEpochs.length ? <div className={styles.epochHistoryList}>{visibleEpochs.map((epoch) => {
      const epochNumber = numberValue(epoch.epochNumber);
      const epochRows = rows.filter((row) => numberValue(row.epochNumber) === epochNumber);
      const authors = arrayValue(epoch.authors);
      const authorCount = numberValue(epoch.authorCount ?? epoch.participantCount) ?? authors.length;
      return <details key={`epoch-${epochNumber ?? "unavailable"}`}>
      <summary aria-label={epochNumber === null ? "Posts in this epoch" : `Posts in Epoch ${display(epochNumber)}`}>
        <span className={styles.epochHistoryIdentity}><strong>{epochNumber === null ? "Epoch unavailable" : `Epoch ${display(epochNumber)}`}</strong></span>
        <EpochAuthorStack authors={authors} count={authorCount} />
        <span className={styles.epochHistoryMeta}><strong>{display(epoch.rewardCount)}</strong><small>{numberValue(epoch.rewardCount) === 1 ? "reward allocated" : "rewards allocated"}</small></span>
        <span className={styles.epochHistoryMeta}><strong>{sol(epoch.allocatedLamports)}</strong><small>allocated in this epoch</small></span>
        <span className={styles.epochHistoryMeta}><strong>{display(epoch.paidCount)} · {sol(epoch.paidLamports)}</strong><small>{simulated ? "paid (simulated)" : "paid on-chain"}</small></span>
        <span aria-hidden="true" className={styles.epochHistoryToggle}>
          <span className={styles.epochHistoryShow}>Show posts</span>
          <span className={styles.epochHistoryHide}>Hide posts</span>
          <CaretDownIcon className={styles.epochHistoryChevron} size={18} />
        </span>
      </summary>
      <div className={styles.epochHistoryBody}>
        {epochRows.length ? epochRows.map((row, index) => <RewardSignalCard online={online} row={row} key={textValue(row.paymentId ?? row.itemId, String(index))} />) : <EmptyRewardState title="Post details unavailable" detail="This epoch has rewards, but its post details are not in the loaded selection." />}
      </div>
    </details>})}</div> : <EmptyRewardState title={online ? "No posts in closed epochs yet" : "Epoch history unavailable"} detail="Epochs with posts will appear here after review." />}
  </section>;
}

function ContributorTable({ online, rows }: { online: boolean; rows: JsonObject[] }) {
  return <section className={`${styles.tablePanel} ${styles.authorsTable}`}>
    <header><div><span>COMMUNITY AUTHORS</span><h2>Author ranking</h2></div><small>Reward amount first · posts break a tie</small></header>
    {rows.length > 0 ? <div className={styles.tableHead}><span>Author</span><span>Posts</span><span>Reward allocated</span><span>Needs wallet</span><span>Paid</span></div> : null}
    {rows.length ? rows.map((row, index) => <article className={styles.tableRow} key={textValue(row.actorKey, String(index))}>
      <div className={styles.rankedIdentity}><strong className={styles.authorRank}>#{display(row.rank ?? index + 1)}</strong><AccountIdentity row={row} /></div>
      <AuthorMetric kind="posts" label={pluralLabel(row.observedCount, "post")} value={display(row.observedCount)} />
      <AuthorMetric kind="allocated" label={pluralLabel(row.allocatedCount, "reward")} value={sol(row.allocatedLamports)} />
      <AuthorMetric empty={numberValue(row.awaitingWalletLamports) === 0} kind="wallet" label="waiting for wallet" value={sol(row.awaitingWalletLamports)} />
      <AuthorMetric kind="paid" label={`${display(row.paidCount)} paid`} value={sol(row.paidLamports)} />
    </article>) : <p className={styles.empty}>{online ? "No public contributors to show yet." : "Contributor rows will populate from the active public Reward projection."}</p>}
  </section>;
}

function AuthorMetric({ empty = false, kind, label, value }: { empty?: boolean; kind: string; label: string; value: string }) {
  return <span className={styles.authorMetric} data-empty={empty || undefined} data-metric={kind}><strong>{value}</strong><small>{kind === "allocated" ? <span className={styles.compactLabel}>Allocated · </span> : null}{label}</small></span>;
}

function EpochAuthorStack({ authors, count }: { authors: JsonObject[]; count: number }) {
  const visible = authors.slice(0, 4);
  return <span aria-label={`${display(count)} ${count === 1 ? "author" : "authors"}`} className={styles.epochHistoryAuthors}>
    <span aria-hidden="true" className={styles.epochAuthorStack}>{visible.map((author, index) => {
      const handle = textValue(author.handle);
      const actorKey = textValue(author.actorKey, `author-${index}`);
      const label = (handle || actorKey).replace(/^@|^x:/, "").slice(0, 2).toUpperCase();
      const provider = callProvider(author);
      if (provider) return <NativeCallAvatar className={styles.epochAuthorAvatar} imageUrl={textValue(author.imageUrl)} key={actorKey} provider={provider} />;
      return <EntityAvatar className={styles.epochAuthorAvatar} imageUrl={textValue(author.imageUrl) || null} key={actorKey} label={label} seed={`reward-epoch:${actorKey}`} shape="circle" />;
    })}{count > visible.length ? <b>+{count - visible.length}</b> : null}</span>
    <small>{display(count)} {count === 1 ? "author" : "authors"}</small>
  </span>;
}

function callProvider(row: JsonObject): "pumpfun" | "fomo" | null {
  const platform = textValue(row.platform).toLowerCase();
  const actorKey = textValue(row.actorKey);
  return platform === "pumpfun" || actorKey.startsWith("pumpfun:") ? "pumpfun"
    : platform === "fomo" || actorKey.startsWith("fomo:") ? "fomo" : null;
}
function NativeCallAvatar({ className, imageUrl, provider }: { className: string; imageUrl: string; provider: "pumpfun" | "fomo" }) {
  const image = useRef<HTMLImageElement>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  useEffect(() => {
    if (image.current?.complete && image.current.naturalWidth > 0) setLoadedUrl(imageUrl);
  }, [imageUrl]);
  return <span className={`${className} ${styles.callAvatar}`}>
    <ProviderMark provider={provider} />
    {imageUrl ? <img alt="" decoding="async" loading="lazy" onError={() => setLoadedUrl(null)} onLoad={() => setLoadedUrl(imageUrl)} ref={image} src={imageUrl} style={{ visibility: loadedUrl === imageUrl ? "visible" : "hidden" }} /> : null}
  </span>;
}
function AccountIdentity({ row }: { row: JsonObject }) {
  const provider = callProvider(row);
  const actorKey = textValue(row.actorKey);
  const wallet = actorKey.split(":").at(-1) || "";
  const actor = provider ? textValue(row.handle) || `${wallet.slice(0, 5)}…${wallet.slice(-4)}`
    : textValue(row.handle) ? `@${textValue(row.handle)}` : textValue(row.actorKey, "Contributor").replace(/^x:/, "@");
  const clean = actor.replace(/^@/, "");
  const label = clean.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const platform = textValue(row.platform).toLowerCase();
  const icon = provider ? null : platform === "telegram" || actorKey.startsWith("telegram:") ? <TelegramLogoIcon aria-hidden="true" size={13} /> : platform === "x" || actorKey.startsWith("x:") || textValue(row.handle) ? <XLogoIcon aria-hidden="true" size={12} /> : null;
  const identity = <>{provider ? <NativeCallAvatar className={styles.avatar} imageUrl={textValue(row.imageUrl)} provider={provider} /> : <EntityAvatar className={styles.avatar} imageUrl={textValue(row.imageUrl) || textValue(row.profileImageUrl) || null} label={label} seed={`reward:${clean}`} shape="circle" />}<span><strong className={styles.accountName}>{icon}{actor}</strong><small>{provider === "pumpfun" ? "Pump.fun" : provider === "fomo" ? "FOMO" : "DALPHA contributor"}</small></span></>;
  return !provider && textValue(row.handle) ? <Link className={styles.identity} href={`/accounts/${encodeURIComponent(textValue(row.handle))}`}>{identity}</Link> : <div className={styles.identity}>{identity}</div>;
}
function RewardAmount({ row }: { row: JsonObject }) {
  const stage = textValue(row.stage);
  const provisional = numberValue(row.preliminaryBaseRewardLamports ?? row.provisionalRewardLamports);
  const base = numberValue(row.baseRewardLamports ?? row.allocatedLamports);
  if (base !== null) return <span className={styles.rewardAmount} data-stage={stage}>
    <strong>{sol(base)}</strong>
    <small>{stage === "paid" ? "Base paid" : stage === "not_allocated" ? "Base not allocated" : "Base allocated"}</small>
  </span>;
  if (provisional !== null) return <span className={styles.rewardAmount} data-provisional="true" data-stage={stage}>
    <strong>≈ {sol(provisional)}</strong>
    <small><span className={styles.compactLabel}>Base · </span>preliminary</small>
  </span>;
  return <span className={styles.rewardAmount} data-stage={stage}><strong>—</strong><small>No Base amount yet</small></span>;
}
function ImpactReward({ row }: { row: JsonObject }) {
  const earned = numberValue(row.impactRewardLamports);
  if (earned !== null) return <span className={styles.rewardImpact} data-earned={earned > 0 || undefined}><strong>{sol(earned)}</strong><small><span className={styles.compactLabel}>Impact · </span>Earned to date</small></span>;
  const impactState = textValue(row.impactRewardState);
  const label = impactState === "observing" ? "Measuring reach" : impactState === "pending_runtime" ? "Impact starts after the epoch closes" : "Not available";
  return <span className={styles.rewardImpact}><strong>—</strong><small><span className={styles.compactLabel}>Impact · </span>{label}</small></span>;
}
function RewardStatusBadge({ row }: { row: JsonObject }) {
  const stage = textValue(row.stage);
  const note = rewardStatusNote(row);
  const reasons = Array.isArray(row.reasonCodes) ? row.reasonCodes : [];
  const base = numberValue(row.baseRewardLamports ?? row.allocatedLamports);
  const label = stage === "not_allocated" && base === 0 && reasons.includes("author_24h_cap_exhausted") ? "24h author cap reached" : stage === "held" && reasons.includes("processing_failed") ? "Review stopped" : stage === "held" && reasons.includes("retry_pending") ? "Retry pending" : friendlyStage(stage);
  const paid = numberValue(row.paidLamports);
  // A simulated settlement has no transaction signature and never links out.
  const simulatedPayment = textValue(row.settlementMode) === "simulation";
  const signature = simulatedPayment ? "" : textValue(row.transactionSignature);
  const paidLabel = stage === "paid" && paid !== null ? <>{simulatedPayment ? "Paid (simulated)" : "Paid"}<span className={styles.paidStatusAmount} data-duplicate={numberValue(row.baseRewardLamports ?? row.allocatedLamports) === paid || undefined}> · {sol(paid)}</span>{signature ? <span className={styles.paidProof}> · {row.samplePost === true ? "sample TX" : "TX"}</span> : null}</> : label;
  return <span className={styles.statusCell}>{row.samplePost === true && stage === "paid" && paid !== null
    ? <SamplePaymentButton amount={sol(paid)} className={styles.statusChip} row={row}>{paidLabel}</SamplePaymentButton>
    : stage === "paid" && paid !== null && signature && row.samplePost !== true
    ? <a aria-label={`Paid ${sol(paid)}. Open Solscan transaction`} className={styles.statusChip} data-stage={stage} href={`https://solscan.io/tx/${encodeURIComponent(signature)}`} rel="noreferrer" target="_blank">{paidLabel}</a>
    : <strong aria-label={row.samplePost === true && stage === "paid" ? `Example payment ${sol(paid)}; no real transaction` : undefined} className={styles.statusChip} data-stage={stage}>{paidLabel}</strong>}
    {note ? <small>{note}</small> : null}
  </span>;
}
function RewardPostLinks({ row }: { row: JsonObject }) {
  const provider = callProvider(row);
  const simulationProof = textValue(row.simulationProofId);
  const source = objectValue(objectValue(row.signal).source);
  const postUrl = textValue(row.artifactUrl) || textValue(source.sourceUrl);
  const postIcon = textValue(row.platform).toLowerCase() === "telegram" ? <TelegramLogoIcon aria-hidden="true" size={13} /> : <XLogoIcon aria-hidden="true" size={12} />;
  return <span className={styles.postActions}>
    {row.samplePost === true ? <span className={styles.postLink}>{postIcon} Example post</span>
      : postUrl ? <a className={styles.postLink} href={postUrl} rel="noreferrer" target="_blank">{postIcon} Open post</a>
      : <small>{provider === "pumpfun" ? "Pump.fun call" : provider === "fomo" ? "FOMO call" : "Post unavailable"}</small>}
    {simulationProof ? <button className={styles.proofButton} onClick={() => void navigator.clipboard?.writeText(simulationProof)} title={simulationProof} type="button">Copy simulation proof</button> : null}
  </span>;
}
function EmptyRewardState({ detail, title }: { detail: string; title: string }) { return <div className={styles.empty}><strong>{title}</strong><small>{detail}</small></div>; }
function searchable(value: JsonObject) { return Object.values(value).filter((item) => typeof item === "string").join(" ").toLowerCase(); }
function viewTitle(value: View) { return ({ current: "Current epoch", queue: "Reward status", payouts: "Epoch history", contributors: "Authors" } as const)[value]; }
function friendlyStage(value: string) { return ({ evidence_building: "Checking post", metrics_wait: "Waiting for results", observed: "Post received", security_review: "Final review", awaiting_wallet: "Awaiting wallet", ready_for_payout: "Ready for payout", not_allocated: "Base not allocated", paid: "Paid", held: "Review needed", excluded: "Not eligible" } as Record<string, string>)[value] ?? "In review"; }
function groupRowsByEpochNumber(rows: JsonObject[], currentEpochNumber: number | null) {
  const groups = new Map<number | null, JsonObject[]>();
  for (const row of rows) {
    const rawEpochNumber = numberValue(row.epochNumber);
    // A Treasury-pending post has no epoch number yet, but it belongs with the
    // epoch that is open right now, not the "earlier / unassigned" group.
    const epochNumber = rawEpochNumber === null && isCurrentEpochRow(row, currentEpochNumber)
      ? currentEpochNumber
      : rawEpochNumber;
    const key = epochNumber === null ? null : epochNumber;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return Array.from(groups, ([epochNumber, items]) => ({ epochNumber, items })).sort((left, right) => {
    if (left.epochNumber === null) return 1;
    if (right.epochNumber === null) return -1;
    return right.epochNumber - left.epochNumber;
  });
}
function mergeRewardRows(queue: JsonObject[], transactions: JsonObject[]) {
  const rows = queue.map((row) => ({ ...row }));
  const byCandidate = new Map<string, number>();
  rows.forEach((row, index) => {
    const candidateId = textValue(row.candidateId);
    if (candidateId) byCandidate.set(candidateId, index);
  });
  const queueRows = new Set(byCandidate.values());
  for (const transaction of transactions) {
    const candidateId = textValue(transaction.candidateId);
    const index = candidateId ? byCandidate.get(candidateId) : undefined;
    const impact = textValue(transaction.rewardKind) === "impact";
    if (index === undefined) {
      rows.push({ ...transaction, stage: "paid" });
      if (candidateId) byCandidate.set(candidateId, rows.length - 1);
      continue;
    }
    const current = rows[index];
    if (queueRows.has(index)) {
      // The post's row already totals its Base and Impact payments; an Impact
      // payment never replaces the Base payment's proof or stage.
      if (!impact) rows[index] = { ...current, ...transaction, paidLamports: current.paidLamports ?? transaction.paidLamports, signal: current.signal, stage: "paid" };
      continue;
    }
    // Several payments of a post outside the loaded queue: add them up and
    // keep the Base payment's proof.
    const paid = (numberValue(current.paidLamports) ?? 0) + (numberValue(transaction.paidLamports) ?? 0);
    rows[index] = impact ? { ...current, paidLamports: paid } : { ...current, ...transaction, paidLamports: paid, stage: "paid" };
  }
  return rows;
}
function display(value: unknown) { const number = numberValue(value); return number === null ? "—" : new Intl.NumberFormat("en-US").format(number); }
function pluralLabel(value: unknown, singular: string) { return `${numberValue(value) === 1 ? singular : `${singular}s`}`; }
function sol(value: unknown) { const lamports = numberValue(value); return lamports === null ? "—" : `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(lamports / 1_000_000_000)} SOL`; }
function lamportsUsd(lamportValue: unknown, directUsdValue: unknown, quotePrice: number | null) { const direct = numberValue(directUsdValue); if (direct !== null) return direct; const lamports = numberValue(lamportValue); return lamports === null || quotePrice === null ? null : (lamports / 1_000_000_000) * quotePrice; }
function signedSolUsd(lamportValue: unknown, usdValue: unknown) { const lamports = numberValue(lamportValue); const usdNumber = numberValue(usdValue); if (lamports === null) return "unavailable"; const solValue = lamports / 1_000_000_000; const sign = solValue > 0 ? "+" : ""; return `${sign}${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(solValue)} SOL${usdNumber === null ? "" : ` · ${usdNumber > 0 ? "+" : ""}${usd(usdNumber)}`}`; }
function usd(value: number) { return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value); }
function duration(value: number | null) { return value === null ? "Unknown" : value % 60 === 0 ? `${value / 60} minute` : `${value} second`; }
