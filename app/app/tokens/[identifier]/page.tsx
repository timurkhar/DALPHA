import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Boxes } from "lucide-react";
import {
  ChatCircleIcon,
  CoinsIcon,
} from "@phosphor-icons/react/ssr";

import { ChainMark } from "@/components/chain-mark";
import { CopyTokenAddress } from "@/components/copy-token-address";
import { EntityAvatar } from "@/components/entity-avatar";
import { EvidenceMediaGallery } from "@/components/evidence-media-gallery";
import { PfVolumeLiveMarketChart as PfVolumeMarketChart } from "@/components/pf-volume-live-market-chart";
import { ProgressiveTokenEvidence } from "@/components/progressive-token-evidence";
import {
  MeasuredSignalCard,
  PlainSocialPostCard,
} from "@/components/product-ui/measured-signal-card";
import { EvidenceEntityText } from "@/components/product-ui/evidence-entity-text";
import { SocialSignalFrame } from "@/components/product-ui/social-signal-frame";
import {
  ActionLink,
  EvidenceSpectrum,
  OnchainActivity,
} from "@/components/product-ui/product-ui";
import {
  EmptyState,
  KeyValueGrid,
  AgentConclusions,
  Section,
  StateStrip,
} from "@/components/public-views";
import { SignalChartCard } from "@/components/signal-chart-card";
import { TokenEvidenceStream } from "@/components/token-evidence-stream";
import { publicApiFetchResult } from "@/lib/api";
import {
  arrayValue,
  chartContextPoints,
  chartFlowPoints,
  numberValue,
  objectValue,
  textValue,
  tokenSocialMarkers,
  type JsonObject,
} from "@/lib/contracts";
import { providerForChainExplorer } from "@/lib/provider-destinations";
import { measuredSignalFromPublicItem } from "@/lib/measured-signals";

export async function generateMetadata({ params }: { params: Promise<{ identifier: string }> }): Promise<Metadata> {
  const identifier = decodeURIComponent((await params).identifier);
  const label = identifier.length > 18 ? `${identifier.slice(0, 7)}…${identifier.slice(-5)}` : identifier;
  return { title: label ? `Token ${label}` : "Token dossier" };
}

export default async function TokenPage({
  params,
  searchParams,
}: {
  params: Promise<{ identifier: string }>;
  searchParams: Promise<{ at?: string; stream?: string; view?: string; calls?: string; callPreview?: string }>;
}) {
  const { identifier } = await params;
  const query = await searchParams;
  const requestedView = query.view === "onchain" ? "onchain" : query.view === "rewards" ? "rewards" : "agent";
  const result = await publicApiFetchResult<JsonObject>(
    `/api/public/v1/tokens/${encodeURIComponent(identifier)}`,
    { timeoutMs: 12_000 },
  );
  if (result.state === "not-found") notFound();
  const projectionUnavailable = result.state === "unavailable";

  const payload = result.state === "ok" ? result.data : {
    availability: "unavailable",
    entity: {
      chainRef: isEvmAddress(identifier) ? "eip155:unknown" : "solana:mainnet",
      mint: identifier,
      address: identifier,
    },
    identity: {},
    market: {},
    chart: {},
    socialMarkers: { items: [] },
    evidence: {
      identity: {},
      summary: {},
      callPerformance: {},
      timeline: [],
    },
    signalChart: {},
    holders: { holders: [] },
    research: {
      projectBrief: {},
      metrics: { publishedReports: 0 },
      publishedSignals: [],
    },
    reward: { availability: "unavailable", token: null },
    state: { coverage: "unavailable", freshness: "unknown" },
    sources: [],
  };

  const entity = objectValue(payload.entity);
  const identity = objectValue(payload.identity);
  const market = objectValue(payload.market);
  const state = objectValue(payload.state);
  const chart = objectValue(payload.chart);
  const flow = chartFlowPoints(chart.flow);
  const context = chartContextPoints(chart.context);
  const chartAvailable = textValue(chart.availability) === "available" || flow.length > 0 || context.length > 0;
  const socialMarkers = tokenSocialMarkers(objectValue(payload.socialMarkers).items);
  const signalChart = objectValue(payload.signalChart);
  const holdersProjection = objectValue(payload.holders);
  const holderSummary = objectValue(holdersProjection.summary);
  const holders = arrayValue(holdersProjection.holders);
  const research = objectValue(payload.research);
  const reward = objectValue(payload.reward);
  const rewardAvailable = textValue(reward.availability) === "available";
  const activeView = requestedView === "rewards" && !rewardAvailable ? "agent" : requestedView;
  const project = objectValue(research.projectBrief);
  // Reviewed conclusions are a strict publication lane. They are intentionally
  // separate from raw evidence.
  const publishedSignals = arrayValue(research.publishedSignals);
  const evidence = objectValue(payload.evidence);
  const evidenceUnavailable = projectionUnavailable || textValue(evidence.availability) === "unavailable";
  const evidenceIdentity = objectValue(evidence.identity);
  const evidenceSummary = objectValue(evidence.summary);
  const evidenceSources = arrayValue(evidence.sources);
  const timeline = arrayValue(evidence.timeline);
  const telegramTimeline = timeline.filter((item) => textValue(item.platform).toLowerCase() === "telegram");
  const xTimeline = timeline.filter((item) => textValue(item.platform).toLowerCase() !== "telegram");
  const previewMint = textValue(entity.mint, identifier);
  const exampleCalls = process.env.NODE_ENV === "development"
    && query.callPreview === "sample"
    && previewMint === "98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump";
  const appCalls = exampleCalls ? [
    { provider: "fomo", externalCallId: "example-fomo-call", authorName: "Example FOMO author", thesis: "Example PAID thesis for testing the source card. No provider observation or Reward decision was made.", calledAt: "2026-09-26T10:45:00Z", unrealizedPnlUsd: 17.26, realizedPnlUsd: 0, holdingsUsd: 35, providerDataAsOf: "2026-09-26T10:46:00Z", sampleCall: true },
    { provider: "pumpfun", externalCallId: "example-pumpfun-call", authorName: "Example Pump.fun caller", wallet: "11111111111111111111111111111111", thesis: "Example PAID callout. The wallet and a qualifying purchase have not been verified.", calledAt: "2026-09-26T10:47:00Z", entryMarketCapUsd: 243810, sampleCall: true },
  ] : arrayValue(evidence.appCalls);
  const fomoCalls = appCalls.filter((item) => textValue(item.provider).toLowerCase() === "fomo");
  const pumpfunCalls = appCalls.filter((item) => ["pump", "pumpfun", "pump.fun"].includes(textValue(item.provider).toLowerCase()));
  const onchainTimeline = arrayValue(evidence.onchainTimeline);
  const callPerformance = objectValue(evidence.callPerformance);

  const mint = textValue(entity.mint, identifier);
  const chainRef = firstText(
    entity.chainRef,
    identity.chainRef,
    evidenceIdentity.chainRef,
  ) || (isEvmAddress(mint) ? "eip155:unknown" : "solana:mainnet");
  const chain = tokenChainDestination(chainRef, mint);
  const ticker = firstText(
    identity.symbol,
    evidenceIdentity.symbol,
    market.ticker,
    market.symbol,
    project.symbol,
  );
  const title = firstText(
    identity.name,
    evidenceIdentity.name,
    project.title,
    market.name,
  ) || (ticker ? `$${ticker}` : "Exact token");
  const primaryTitle = ticker ? `$${ticker}` : title;
  const image = firstText(
    identity.imageUrl,
    evidenceIdentity.imageUrl,
    project.imageUrl,
    market.imageUrl,
    market.image,
  );
  const websiteUrl = firstText(
    identity.websiteUrl,
    evidenceIdentity.websiteUrl,
    market.websiteUrl,
    project.websiteUrl,
    project.website,
  );
  const xUrl = firstText(
    identity.twitterUrl,
    evidenceIdentity.twitterUrl,
    market.xUrl,
    project.xUrl,
    project.twitterUrl,
  );
  const telegramUrl = firstText(
    identity.telegramUrl,
    evidenceIdentity.telegramUrl,
    market.telegramUrl,
    project.telegramUrl,
  );
  const xHandle = xAccountHandle(xUrl);
  const holderMetrics = {
    score: firstNumber(holderSummary.holderScore, market.holderScore),
    count: firstNumber(holderSummary.holderCount, market.holderCount),
    trading: firstNumber(holderSummary.tradingHolderCount, market.tradingHolderCount),
    top10: firstNumber(holderSummary.top10Percent, market.top10Percent),
    farmerRisk: firstNumber(holderSummary.farmerRiskScore, market.farmerRiskScore),
    qualityChecked: firstNumber(holderSummary.qualityChecked, market.holderQualityCoverage),
    qualityWeighted: firstNumber(holderSummary.qualityWeighted, market.holderQualityWeighted),
  };
  const hasHolderSummary = Object.values(holderMetrics).some((value) => value !== null);
  const identityPvp = {
    pvp: market.pvp ?? market.pvpState ?? market.groupRole,
    metadataNovelty: market.metadataNovelty ?? market.identityState,
    sourceSequence: market.sequence ?? chart.sequence,
  };
  const hasIdentityPvp = Object.values(identityPvp).some((value) => (
    value !== null && value !== undefined && value !== ""
  ));
  const measuredEvents = numberValue(evidenceSummary.measuredEvents) ?? timeline.filter((item) => {
    const outcome = objectValue(item.outcome);
    const marketAtPost = objectValue(item.marketAtPost);
    const baseline = "marketAtPost" in item
      ? [marketAtPost.marketCapUsd, marketAtPost.marketCapSol]
      : [outcome.calledMarketCapUsd, outcome.calledMarketCapSol];
    return baseline.some((value) => (numberValue(value) ?? 0) > 0);
  }).length;
  const sourceCount = numberValue(evidenceSummary.authors) ?? 0;
  const totalMentions = numberValue(evidenceSummary.mentions) ?? timeline.length;
  const sources = arrayValue(payload.sources);

  return (
    <div className="page token-dossier-page token-research-page">

      <div className="token-dossier-workspace-frame">
      <section className="token-dossier-hero">
        <header className="token-dossier-hero-main">
          {chain.explorerUrl ? <a
            aria-label={`Open token in ${chain.explorerLabel}`}
            className="token-dossier-avatar-link"
            href={chain.explorerUrl}
            rel="noreferrer"
            target="_blank"
            title={`Open in ${chain.explorerLabel}`}
          >
            <EntityAvatar
              alt={title}
              className="token-dossier-avatar"
              imageUrl={image}
              label={(ticker || title).slice(0, 2)}
              loading="eager"
              seed={`token:${mint}`}
            />
          </a> : <EntityAvatar
            alt={title}
            className="token-dossier-avatar"
            imageUrl={image}
            label={(ticker || title).slice(0, 2)}
            loading="eager"
            seed={`token:${mint}`}
          />}
          <div className="token-dossier-copy">
            <div className="token-identity-title-row">
              <h1>{primaryTitle}</h1>
              {title !== primaryTitle ? <span className="token-display-name">{title}</span> : null}
            </div>
            <p>
              {textValue(
                project.oneLineSummary,
                "Posts, call results and on-chain activity for this token.",
              )}
            </p>
            <div className="token-identity-socials token-hero-links" aria-label="Official project channels">
              {xUrl ? <ActionLink ariaLabel={`Open ${xHandle || "project account"} on X`} href={xUrl} kind="source" provider="x">{xHandle || "X account"}</ActionLink> : null}
              {telegramUrl ? <ActionLink href={telegramUrl} kind="source" provider="telegram">Telegram</ActionLink> : null}
              {websiteUrl ? <ActionLink href={websiteUrl} kind="source" provider="website">Website</ActionLink> : null}
              <span className={`status-pill token-linked-posts ${totalMentions ? "good" : "warn"}`}>
                {projectionUnavailable
                  ? "projection unavailable"
                  : totalMentions
                    ? `${totalMentions} linked ${totalMentions === 1 ? "post" : "posts"}`
                    : "no linked posts yet"}
              </span>
            </div>
          </div>
        </header>
        <div className="token-dossier-link-panel">
          <div className="token-resource-strip">
            <div className="token-resource-contract">
              <CopyTokenAddress
                address={mint}
                ariaLabel={`Copy ${chain.label} token contract ${mint}`}
                className="token-contract-address"
                label={mint}
                mark={<ChainMark chainRef={chainRef} size={17} />}
                showActionLabel={false}
              />
            </div>
            <span aria-hidden="true" className="token-resource-separator" />
            <div className="token-resource-actions token-hero-links" data-resource-kind="market">
              {chain.gmgnUrl ? <ActionLink href={chain.gmgnUrl} kind="market" provider="gmgn">GMGN</ActionLink> : null}
              <ActionLink href={chain.dexscreenerUrl} kind="market" provider="dexscreener">Dexscreener</ActionLink>
              {chain.explorerUrl ? <ActionLink href={chain.explorerUrl} kind="explorer" provider={providerForChainExplorer(chainRef)}>{chain.explorerLabel}</ActionLink> : null}
            </div>
          </div>
        </div>
      </section>

      <nav aria-label="Token dossier views" className="token-source-tabs">
        <div className="token-source-tabs-menu">
          <Link
            aria-current={activeView === "agent" ? "page" : undefined}
            className={activeView === "agent" ? "active" : ""}
            href={`/tokens/${encodeURIComponent(mint)}?view=agent`}
          >
            <ChatCircleIcon size={17} />
            <span><strong>Research</strong><small>social evidence &amp; conclusions</small></span>
          </Link>
          <Link
            aria-current={activeView === "onchain" ? "page" : undefined}
            className={activeView === "onchain" ? "active" : ""}
            href={`/tokens/${encodeURIComponent(mint)}?view=onchain`}
          >
            <Boxes aria-hidden="true" size={17} />
            <span><strong>On-chain</strong><small>market, PVP, holders &amp; flow</small></span>
          </Link>
          {rewardAvailable ? (
            <Link
              aria-current={activeView === "rewards" ? "page" : undefined}
              className={activeView === "rewards" ? "active" : ""}
              href={`/tokens/${encodeURIComponent(mint)}?view=rewards`}
            >
              <CoinsIcon size={17} />
              <span><strong>Community</strong><small>active DALPHA reward program</small></span>
            </Link>
          ) : null}
        </div>
      </nav>

      {projectionUnavailable ? (
        <StateStrip
          availability="unavailable"
          coverage="unavailable"
          freshness="unknown"
          dataAsOf={null}
        />
      ) : null}

      {evidenceUnavailable && !projectionUnavailable ? (
        <StateStrip availability="unavailable" coverage="unavailable" freshness="unknown" dataAsOf={null} />
      ) : null}

      <div className="metric-grid token-dossier-summary">
        <article className="metric-card"><span>Posts</span><strong>{evidenceUnavailable ? "—" : displayNumber(evidenceSummary.mentions)}</strong><small>{evidenceUnavailable ? "temporarily unavailable" : ""}</small></article>
        <article className="metric-card"><span>Source accounts</span><strong>{evidenceUnavailable ? "—" : sourceCount}</strong><small>{evidenceUnavailable ? "temporarily unavailable" : ""}</small></article>
        <article className="metric-card"><span>Market snapshots</span><strong>{projectionUnavailable ? "—" : measuredEvents}</strong><small>{projectionUnavailable ? "temporarily unavailable" : "Market data at post time"}</small></article>
        <article className="metric-card"><span>Reviewed conclusions</span><strong>{projectionUnavailable ? "—" : publishedSignals.length}</strong><small>{projectionUnavailable ? "temporarily unavailable" : publishedSignals.length ? "published Brain versions" : "none published yet"}</small></article>
      </div>

      {activeView === "agent" ? (
        <div className="token-agent-workspace">
          {publishedSignals.length ? (
            <AgentConclusions
              availability="available"
              dataAsOf={publishedSignals[0]?.publishedAt}
              title="Reviewed conclusions"
              value={publishedSignals}
            />
          ) : null}
          <ProjectBrief value={project} />
          {!projectionUnavailable ? (
            <CallPerformance
              authors={sourceCount}
              measuredEvents={measuredEvents}
              mentions={totalMentions}
              ticker={ticker}
              value={callPerformance}
            />
          ) : null}
          {timeline.length ? <SocialAttitude posts={timeline} /> : null}
          {textValue(signalChart.contract) === "signal_chart_artifact_v1" ? (
            <Section title="How the signal developed" note="Calls, related posts and changes in DALPHA’s assessment.">
              <SignalChartCard value={signalChart} preset="compact" />
            </Section>
          ) : null}
          <section className="panel token-source-timeline" id="social">
            <TokenEvidenceStream
              header={(
                <div className="token-evidence-heading">
                  <h2>Evidence timeline</h2>
                  <p>{exampleCalls ? "Local call examples · no provider request, account verification, Reward decision or payout." : "X and Telegram posts, app-native calls and on-chain activity linked to this asset."}</p>
                </div>
              )}
              initialStream={query.stream === "onchain"
                ? "onchain"
                : query.stream === "telegram"
                  ? "telegram"
                : query.stream === "fomo"
                  ? "fomo"
                  : query.stream === "pumpfun"
                    ? "pumpfun"
                    : query.stream === undefined && !xTimeline.length && telegramTimeline.length
                      ? "telegram"
                      : "social"}
              fomoContent={<AppCallEvidence items={fomoCalls} provider="fomo" layout={query.calls === "compact" && process.env.NODE_ENV === "development" ? "compact" : "rail"} />}
              fomoCount={fomoCalls.length}
              onchainContent={onchainTimeline.length ? (
                <ProgressiveTokenEvidence variant="onchain" items={onchainTimeline.map((item, index) => (
                    <TokenOnchainEvidence
                      key={textValue(item.key, `onchain-${index}`)}
                      mint={mint}
                      ticker={ticker}
                      value={item}
                    />
                  ))} />
              ) : (
                <p className="token-timeline-empty">
                  {evidenceUnavailable
                    ? "On-chain activity is temporarily unavailable."
                    : "No on-chain call metrics are linked to this exact token yet."}
                </p>
              )}
              onchainCount={onchainTimeline.length}
              pumpfunContent={<AppCallEvidence items={pumpfunCalls} provider="pumpfun" layout={query.calls === "compact" && process.env.NODE_ENV === "development" ? "compact" : "rail"} />}
              pumpfunCount={pumpfunCalls.length}
              socialContent={xTimeline.length ? (
                <ProgressiveTokenEvidence variant="feed" items={xTimeline.map((item, index) => (
                    <TokenEvidence
                      key={textValue(item.key, `evidence-${index}`)}
                      mint={mint}
                      ticker={ticker}
                      value={item}
                    />
                  ))} />
              ) : (
                <p className="token-timeline-empty">
                  {evidenceUnavailable
                    ? "Posts are temporarily unavailable."
                    : "No X posts in this view."}
                </p>
              )}
              socialCount={xTimeline.length}
              telegramContent={telegramTimeline.length ? (
                <ProgressiveTokenEvidence variant="feed" items={telegramTimeline.map((item, index) => (
                    <TokenEvidence
                      key={textValue(item.key, `telegram-evidence-${index}`)}
                      mint={mint}
                      ticker={ticker}
                      value={item}
                    />
                  ))} />
              ) : (
                <p className="token-timeline-empty">
                  {evidenceUnavailable
                    ? "Posts are temporarily unavailable."
                    : "No Telegram posts in this view."}
                </p>
              )}
              telegramCount={telegramTimeline.length}
            />
          </section>
        </div>
      ) : activeView === "rewards" ? (
        <RewardTokenPanel mint={mint} value={reward} />
      ) : (
        <>
          <StateStrip
            availability={textValue(payload.availability)}
            coverage={textValue(state.coverage)}
            freshness={textValue(state.freshness)}
            dataAsOf={objectValue(sources[0]).dataAsOf}
          />
          <Section
            eyebrow={null}
            title="Market snapshot"
            note="Latest available market figures."
          >
            <MarketSnapshot value={market} chainLabel={chain.label} />
          </Section>
          {hasIdentityPvp ? (
            <Section title="Identity & PVP" note="PVP and metadata novelty remain independent measurements.">
              <KeyValueGrid value={identityPvp} />
            </Section>
          ) : null}
          {chartAvailable ? (
            <Section
              title="Market cap, flow & social signals"
              note="Saved market history with exact-token social events."
            >
            <PfVolumeMarketChart
              context={context}
              flow={flow}
              focusAt={query.at}
              initialSequence={numberValue(chart.sequence) ?? 0}
              mint={mint}
              socialMarkers={socialMarkers}
            />
            <div className="chart-source-note">
                  PF Volume first-party market tape · social markers are stored exact-token source events.
            </div>
            </Section>
          ) : null}
          <Section
            eyebrow={null}
            title="Holder context"
            note="The holder total may include wallets not listed below."
          >
            {hasHolderSummary ? (
              <div className="token-holder-context">
                <div className="token-holder-context-grid">
                  <HolderMetric label="Holders" value={formatIntegerMetric(holderMetrics.count)} />
                  <HolderMetric label="Trading holders" value={formatIntegerMetric(holderMetrics.trading)} />
                  <HolderMetric label="Top 10 share" value={formatMetric(holderMetrics.top10, "%")} />
                  <HolderMetric label="Holder score" value={formatMetric(holderMetrics.score, "/100")} />
                  <HolderMetric label="Farmer risk" value={formatMetric(holderMetrics.farmerRisk, "/100")} />
                  <HolderMetric label="Quality checked" value={formatIntegerMetric(holderMetrics.qualityChecked)} />
                  <HolderMetric label="Quality weighted" value={formatMetric(holderMetrics.qualityWeighted, "/100")} />
                  <HolderMetric label="Wallet rows" value={holders.length ? formatIntegerMetric(holders.length) : "—"} />
                </div>
                <footer>
                  <span>{textValue(holderSummary.holderHealth) || textValue(market.holderHealthStatus, "Aggregate available")}</span>
                  <p>
                  {holders.length
                    ? `${holders.length} bounded wallet rows are published from the stored census.`
                    : "The aggregate holder count is available; wallet-level rows have not been published for this token."}
                  </p>
                </footer>
              </div>
            ) : null}
            {holders.length ? (
              <div className="token-holder-table">
                <div className="token-holder-row token-holder-head">
                  <span>#</span><span>Owner</span><span>Profile</span><span>Signals</span><span>Amount</span><span>Share</span>
                </div>
                {holders.slice(0, 20).map((holder, index) => {
                  const address = textValue(holder.address) || textValue(holder.wallet);
                  const wallet = objectValue(holder.wallet);
                  const signals = objectValue(holder.signals);
                  const tags = [
                    signals.createBundle ? "bundle" : "",
                    signals.sniper ? "sniper" : "",
                    signals.transferOnly ? "transfer-only" : "",
                    signals.kol ? "KOL" : "",
                    wallet.isSmart ? "smart" : "",
                    wallet.isRisk ? "risk" : "",
                  ].filter(Boolean);
                  return (
                    <article className="token-holder-row" key={address || index}>
                      <span>{numberValue(holder.rank) ?? index + 1}</span>
                      <span>
                        <code title={address}>{shortAddress(address)}</code>
                        {address ? <Link href={`/wallets/solana:mainnet/${encodeURIComponent(address)}`}>Wallet context</Link> : null}
                      </span>
                      <span>
                        <strong>{textValue(wallet.label) || textValue(wallet.handle) || "unlabelled"}</strong>
                        <small>{numberValue(wallet.quality) === null ? "quality pending" : `quality ${Math.round(numberValue(wallet.quality) ?? 0)}`}</small>
                      </span>
                      <span>{tags.length ? tags.map((tag) => <i data-risk={tag === "risk"} key={tag}>{tag}</i>) : <small>none published</small>}</span>
                      <span>{textValue(holder.amountUi, "—")}</span>
                      <span>{formatMetric(numberValue(holder.percent), "%")}</span>
                    </article>
                  );
                })}
              </div>
            ) : !hasHolderSummary ? (
              <EmptyState>Holder details are not available yet.</EmptyState>
            ) : null}
          </Section>
        </>
      )}
      </div>
    </div>
  );
}

function RewardTokenPanel({ mint, value }: { mint: string; value: JsonObject }) {
  const token = objectValue(value.token);
  const epoch = objectValue(value.currentEpochSummary);
  const warnings = stringArray(value.warnings);

  return (
    <div className="token-agent-workspace">
      <StateStrip
        availability={textValue(value.availability)}
        coverage="active DALPHA program only"
        freshness={textValue(value.freshness)}
        dataAsOf={value.dataAsOf}
      />
      <Section
        title="Community reward program"
        note="Stored, read-only reward state bound to this exact active DALPHA mint."
      >
        <div className="metric-grid">
          <article className="metric-card">
            <span>Program</span>
            <strong>{textValue(value.programState, "unavailable")}</strong>
            <small>{textValue(value.programVersion, "version unavailable")}</small>
          </article>
          <article className="metric-card">
            <span>Epoch</span>
            <strong>{formatIntegerMetric(numberValue(epoch.epoch_number))}</strong>
            <small>{textValue(epoch.status, "state unavailable")}</small>
          </article>
          <article className="metric-card">
            <span>Community available</span>
            <strong>{formatIntegerMetric(numberValue(value.communityAvailableLamports))}</strong>
            <small>finalized balance for the selected revision</small>
          </article>
          <article className="metric-card">
            <span>Paid actors</span>
            <strong>{formatIntegerMetric(numberValue(value.uniquePaidActors))}</strong>
            <small>confirmed public receipts</small>
          </article>
        </div>
        <KeyValueGrid
          value={{
            mint: textValue(token.mint, mint),
            ticker: textValue(token.ticker, "DALPHA"),
            tokenIdentityVersion: value.tokenIdentityVersion,
            chainFinalityAsOf: value.chainFinalityAsOf,
          }}
        />
        {warnings.length ? <p>{warnings.join(" · ")}</p> : null}
        <Link className="link-pill" href="/rewards">Open full community rewards</Link>
      </Section>
    </div>
  );
}

function ProjectBrief({ value }: { value: JsonObject }) {
  const title = textValue(value.title) || textValue(value.symbol);
  const summary = textValue(value.oneLineSummary);
  const currentStage = textValue(value.currentStage);
  const takeaways = stringArray(value.keyTakeaways).slice(0, 3);
  const details = objectValue(value.details);
  const narrative = objectValue(details.narrative);
  const social = objectValue(details.social);
  const verifiedFacts = arrayValue(details.verifiedFacts).slice(0, 12);
  const recentDevelopments = arrayValue(details.recentDevelopments).slice(0, 12);
  const publicTeam = arrayValue(details.publicTeam).slice(0, 8);
  const notableMentions = arrayValue(social.notableMentions).slice(0, 12);
  const risks = stringArray(details.socialRisks).slice(0, 12);
  const catalysts = stringArray(details.catalysts).slice(0, 12);
  const nextChecks = stringArray(details.nextChecks).slice(0, 12);
  const hasDetails = Boolean(
    textValue(details.originStory)
    || textValue(narrative.mainStory)
    || textValue(narrative.currentAngle)
    || textValue(narrative.realityVsClaims)
    || textValue(social.activitySummary)
    || verifiedFacts.length
    || recentDevelopments.length
    || publicTeam.length
    || notableMentions.length
    || risks.length
    || catalysts.length
    || nextChecks.length
  );
  if (!title && !summary && !currentStage && !takeaways.length) return null;

  return (
    <section className="panel token-project-brief">
      <header>
        <div>
          <span className="token-section-eyebrow">Project brief</span>
          <h2>{title || "Stored project profile"}</h2>
        </div>
      </header>
      {summary ? <p className="token-project-brief-summary">{summary}</p> : null}
      {(currentStage || takeaways.length) ? (
        <div className="token-project-brief-grid">
          {currentStage ? (
            <article>
              <span>Development so far</span>
              <p>{currentStage}</p>
            </article>
          ) : null}
          {takeaways.length ? (
            <article>
              <span>Why people noticed</span>
              <ul>{takeaways.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
          ) : null}
        </div>
      ) : null}
      {hasDetails ? (
        <details className="token-project-brief-details">
          <summary>Read the full project research</summary>
          <div className="token-project-brief-grid">
            {textValue(details.originStory) ? <article><span>Project story</span><p>{textValue(details.originStory)}</p></article> : null}
            {textValue(narrative.mainStory) ? <article><span>What it does</span><p>{textValue(narrative.mainStory)}</p></article> : null}
            {textValue(narrative.currentAngle) ? <article><span>Why it is getting attention</span><p>{textValue(narrative.currentAngle)}</p></article> : null}
            {recentDevelopments.length ? <article><span>Development timeline</span><ul>{recentDevelopments.map((item, index) => {
              const development = objectValue(item);
              const text = textValue(development.development);
              const sourceUrl = textValue(development.sourceUrl);
              return text ? <li key={`${text}-${index}`}>{text}{sourceUrl ? <> · <a href={sourceUrl} rel="noreferrer" target="_blank">source</a></> : null}</li> : null;
            })}</ul></article> : null}
            {textValue(social.activitySummary) ? <article><span>Community response</span><p>{textValue(social.activitySummary)}</p></article> : null}
            {notableMentions.length ? <article><span>Accounts in the story</span><ul>{notableMentions.map((item, index) => {
              const mention = objectValue(item);
              const account = textValue(mention.account);
              const summary = textValue(mention.summary);
              const sourceUrl = textValue(mention.sourceUrl);
              return account && summary && sourceUrl ? <li key={`${account}-${index}`}><a href={sourceUrl} rel="noreferrer" target="_blank">{account}</a> · {summary}</li> : null;
            })}</ul></article> : null}
            {publicTeam.length ? <article><span>Public team</span><ul>{publicTeam.map((item, index) => {
              const actor = objectValue(item);
              const name = textValue(actor.name);
              const role = textValue(actor.role);
              const accountUrl = textValue(actor.accountUrl);
              return name ? <li key={`${name}-${index}`}>{accountUrl ? <a href={accountUrl} rel="noreferrer" target="_blank">{name}</a> : name}{role ? ` · ${role}` : ""}</li> : null;
            })}</ul></article> : null}
            {verifiedFacts.length ? <article><span>Confirmed details</span><ul>{verifiedFacts.map((item, index) => {
              const fact = objectValue(item);
              const claim = textValue(fact.claim);
              const sourceUrl = textValue(fact.sourceUrl);
              return claim ? <li key={`${claim}-${index}`}>{claim}{sourceUrl ? <> · <a href={sourceUrl} rel="noreferrer" target="_blank">source</a></> : null}</li> : null;
            })}</ul></article> : null}
            {textValue(narrative.realityVsClaims) ? <article><span>Evidence check</span><p>{textValue(narrative.realityVsClaims)}</p></article> : null}
            {catalysts.length ? <article><span>Growth drivers</span><ul>{catalysts.map((item) => <li key={item}>{item}</li>)}</ul></article> : null}
            {risks.length ? <article><span>Counterpoints</span><ul>{risks.map((item) => <li key={item}>{item}</li>)}</ul></article> : null}
            {nextChecks.length ? <article><span>Next milestones</span><ul>{nextChecks.map((item) => <li key={item}>{item}</li>)}</ul></article> : null}
          </div>
        </details>
      ) : null}
      <footer>
        <span>Based on available data</span>
        <time>Updated {formatDateTime(value.researchedAt)}</time>
      </footer>
    </section>
  );
}

function CallPerformance({
  authors,
  measuredEvents,
  mentions,
  ticker,
  value,
}: {
  authors: number;
  measuredEvents: number;
  mentions: number;
  ticker: string;
  value: JsonObject;
}) {
  const tickerLabel = ticker ? `$${ticker}` : "this token";
  const firstMarketCap = numberValue(value.firstObservedMarketCapUsd);
  const currentMarketCap = numberValue(value.currentMarketCapUsd);
  const athMarketCap = numberValue(value.athMarketCapUsd);
  const currentIsCompatible = firstMarketCap === null
    || currentMarketCap === null
    || (currentMarketCap / firstMarketCap >= 0.01 && currentMarketCap / firstMarketCap <= 100);
  const athIsCompatible = firstMarketCap === null
    || athMarketCap === null
    || (athMarketCap / firstMarketCap >= 1 && athMarketCap / firstMarketCap <= 100);
  const safeCurrentMarketCap = currentIsCompatible ? currentMarketCap : null;
  const safeAthMarketCap = athIsCompatible ? athMarketCap : firstMarketCap;
  const safeCurrentMultiple = firstMarketCap && safeCurrentMarketCap !== null
    ? safeCurrentMarketCap / firstMarketCap
    : null;
  const safePeakMultiple = firstMarketCap && safeAthMarketCap !== null
    ? Math.max(1, safeAthMarketCap / firstMarketCap)
    : null;
  return (
    <section className="panel token-call-overview">
      <div className="panel-header compact">
        <div>
          <h2>Call performance</h2>
          <p>Market change after the first call.</p>
        </div>
      </div>
      <div className="token-market-journey">
        <span><small>First {tickerLabel} call</small><strong>{firstMarketCap === null && textValue(value.firstObservedAt) ? "Captured" : money(value.firstObservedMarketCapUsd)}</strong><em>{textValue(value.firstObservedHandle) ? `@${textValue(value.firstObservedHandle)}${firstMarketCap === null ? " · market pending" : ""}` : "source pending"}</em></span>
        <span><small>ATH after call</small><strong>{money(safeAthMarketCap)}</strong><em>{multiple(safePeakMultiple)}</em></span>
        <span><small>Current</small><strong>{money(safeCurrentMarketCap)}</strong><em>{multiple(safeCurrentMultiple)}</em></span>
        <span><small>Liquidity</small><strong>{money(value.liquidityUsd)}</strong><em>{formatIntegerMetric(numberValue(value.holderCount))} holders</em></span>
      </div>
      <div className="token-call-facts">
        <span><small>First mention</small><strong>{formatDateTime(value.firstObservedAt)}</strong><em>{textValue(value.firstObservedHandle) ? `@${textValue(value.firstObservedHandle)}` : "source pending"}</em></span>
        <span><small>Tracked posts</small><strong>{mentions}</strong><em>{authors} distinct authors</em></span>
        <span><small>Market snapshots</small><strong>{measuredEvents}</strong><em>Market data at post time</em></span>
        <span><small>Exact-contract evidence</small><strong>{mentions} {mentions === 1 ? "post" : "posts"}</strong><em>{authors} independent {authors === 1 ? "source" : "sources"}</em></span>
      </div>
    </section>
  );
}

function MarketSnapshot({ value, chainLabel }: { value: JsonObject; chainLabel: string }) {
  const entries = [
    { label: "Network", value: chainLabel, available: Boolean(textValue(value.chainRef)) },
    { label: "Price", value: price(value.priceUsd), available: numberValue(value.priceUsd) !== null },
    { label: "Market cap", value: marketCapValue(value.marketCapUsd, value.marketCapSol), available: numberValue(value.marketCapUsd) !== null || numberValue(value.marketCapSol) !== null },
    { label: "Liquidity", value: money(value.liquidityUsd), available: numberValue(value.liquidityUsd) !== null },
    { label: "24h volume", value: money(value.volume24hUsd), available: numberValue(value.volume24hUsd) !== null },
    { label: "Holders", value: formatIntegerMetric(numberValue(value.holderCount)), available: numberValue(value.holderCount) !== null },
    { label: "Top 10 share", value: marketPercent(value.top10Percent), available: numberValue(value.top10Percent) !== null },
    { label: "Team share", value: marketPercent(value.devTeamPercent), available: numberValue(value.devTeamPercent) !== null },
    { label: "Smart wallets", value: formatIntegerMetric(numberValue(value.smartWallets)), available: numberValue(value.smartWallets) !== null },
    { label: "Renowned wallets", value: formatIntegerMetric(numberValue(value.renownedWallets)), available: numberValue(value.renownedWallets) !== null },
    { label: "Sniper wallets", value: formatIntegerMetric(numberValue(value.sniperWallets)), available: numberValue(value.sniperWallets) !== null },
    { label: "Bundler wallets", value: formatIntegerMetric(numberValue(value.bundlerWallets)), available: numberValue(value.bundlerWallets) !== null },
    { label: "Launchpad", value: marketLaunchpad(value.launchpad), available: Boolean(textValue(value.launchpad)) },
    { label: "ATH market cap", value: money(value.athMarketCapUsd), available: numberValue(value.athMarketCapUsd) !== null },
    { label: "Updated", value: formatDateTime(value.dataAsOf), available: Boolean(textValue(value.dataAsOf)) },
  ].filter((entry) => entry.available);
  if (!entries.length) return <EmptyState>No published measurements are available for this section.</EmptyState>;
  return (
    <div className="key-value-grid token-market-snapshot-grid">
      {entries.map((entry) => <div key={entry.label}><span>{entry.label}</span><strong>{entry.value}</strong></div>)}
    </div>
  );
}

function SocialAttitude({ posts }: { posts: JsonObject[] }) {
  const windowStart = Date.now() - 5 * 24 * 60 * 60 * 1000;
  const latestByAuthor = new Map<string, JsonObject>();
  for (const post of [...posts].sort((left, right) => Date.parse(textValue(right.eventAt)) - Date.parse(textValue(left.eventAt)))) {
    const eventAt = Date.parse(textValue(post.eventAt));
    if (!Number.isFinite(eventAt) || eventAt < windowStart) continue;
    const author = firstText(post.contentAuthor, post.canonicalActorKey, post.handle);
    if (!author) continue;
    const authorKey = author.toLowerCase().replace(/^x:/, "");
    if (!latestByAuthor.has(authorKey)) latestByAuthor.set(authorKey, post);
  }
  const buckets: Record<SocialTone, number> = { negative: 0, neutral: 0, positive: 0, unknown: 0 };
  for (const post of latestByAuthor.values()) {
    buckets[classifyTone(textValue(objectValue(post.signal).tone))] += 1;
  }
  const classified = buckets.negative + buckets.neutral + buckets.positive;
  const position = classified ? (buckets.positive - buckets.negative) / classified : null;
  const tone = position === null ? "unknown" : position > .15 ? "positive" : position < -.15 ? "negative" : "neutral";
  const reading = tone === "unknown" ? "Awaiting positions" : tone === "positive" ? "Bullish leaning" : tone === "negative" ? "Critical leaning" : "Mixed / neutral";
  return (
    <section className="token-social-attitude" aria-label="Community stance">
      <EvidenceSpectrum
        highLabel="Bullish"
        lowLabel="Critical / FUD"
        metrics={[
          { label: "Bullish sources", value: String(buckets.positive) },
          { label: "Critical sources", value: String(buckets.negative) },
          { label: "No clear position", value: String(buckets.neutral + buckets.unknown) },
          { label: "Authors read", value: String(latestByAuthor.size) },
        ]}
        middleLabel="Mixed / neutral"
        position={position}
        reading={reading}
        showReading={false}
        title="Community stance"
        tone={tone}
      />
    </section>
  );
}

function AppCallEvidence({
  items,
  provider,
  layout,
}: {
  items: JsonObject[];
  provider: "fomo" | "pumpfun";
  layout: "rail" | "compact";
}) {
  const providerLabel = provider === "fomo" ? "FOMO" : "Pump.fun";
  return (
    items.length ? (
      <ProgressiveTokenEvidence variant="app" items={items.map((item, index) => (
          <AppCallCard key={textValue(item.externalCallId, `${provider}-${index}`)} layout={layout} provider={provider} value={item} />
        ))} />
    ) : (
      <p className="token-timeline-empty">No {providerLabel} calls have been captured for this token yet.</p>
    )
  );
}

function AppCallCard({
  layout,
  provider,
  value,
}: {
  layout: "rail" | "compact";
  provider: "fomo" | "pumpfun";
  value: JsonObject;
}) {
  const providerLabel = provider === "fomo" ? "FOMO" : "Pump.fun";
  const sampleCall = value.sampleCall === true;
  const author = firstText(value.authorName, value.authorHandle, value.callerUsername, value.username) || "Captured caller";
  const wallet = textValue(value.wallet);
  const thesis = firstText(value.thesis, value.text) || "A written thesis was not included with this call.";
  const sourceUrl = textValue(value.sourceUrl);
  const calledAt = firstText(value.calledAt, value.eventAt);
  const entryMarketCap = numberValue(value.entryMarketCapUsd) ?? numberValue(value.calloutMarketCapUsd);
  const realizedPnl = numberValue(value.realizedPnlUsd);
  const unrealizedPnl = numberValue(value.unrealizedPnlUsd);
  const holdings = numberValue(value.holdingsUsd);
  const providerDataAsOf = textValue(value.providerDataAsOf);
  const providedProfileUrl = textValue(value.authorProfileUrl);
  const profileUrl = sampleCall ? "" : provider === "pumpfun" && wallet
    ? `https://pump.fun/profile/${encodeURIComponent(wallet)}`
    : /^https:\/\//i.test(providedProfileUrl) ? providedProfileUrl : "";
  const authorXUrl = textValue(value.authorXUrl);
  const authorFollowers = numberValue(value.authorFollowers);
  const authorBio = textValue(value.authorBio);
  const authorRole = provider === "pumpfun" ? "app caller" : "thesis author";
  const authorMeta = authorFollowers === null ? authorRole : `${authorFollowers.toLocaleString("en-US")} followers`;
  const authorIdentity = (
    <>
      <EntityAvatar className="token-app-call-avatar" imageUrl={textValue(value.authorAvatarUrl) || null} label={callAvatarLabel(author)} seed={wallet || author} shape="circle" />
      <span>
        <strong>{author.replace(/^@/, "")}</strong>
        <small>{providerLabel} · {authorMeta}</small>
        {authorBio ? <small className="token-app-call-bio">{authorBio}</small> : null}
      </span>
    </>
  );
  const pnlTone = unrealizedPnl === null ? "neutral" : unrealizedPnl < 0 ? "negative" : "positive";
  return (
    <article className="token-app-call-card" data-layout={layout} data-provider={provider}>
      <div className="token-app-call-story">
        <div className="token-app-call-post">
          <header className="token-app-call-identity">
            {profileUrl ? <a href={profileUrl} rel="noreferrer" target="_blank">{authorIdentity}</a> : <div>{authorIdentity}</div>}
            <span className="token-app-call-kind">{sampleCall ? `Example ${providerLabel} call` : `${providerLabel} call`}</span>
          </header>
          <p>{thesis}</p>
        </div>
        <footer>
          <span className="token-app-call-actions">
            {profileUrl ? <ActionLink href={profileUrl} kind="source" provider={provider === "pumpfun" ? "pumpfun" : "external"}>Profile</ActionLink> : null}
            {wallet && sampleCall ? <span>Example wallet · not verified</span> : wallet ? <ActionLink href={`https://solscan.io/account/${encodeURIComponent(wallet)}`} kind="source" provider="external">Wallet {shortAddress(wallet)}</ActionLink> : null}
            {!sampleCall && authorXUrl.startsWith("https://x.com/") ? <ActionLink href={authorXUrl} kind="source" provider="x">X profile</ActionLink> : null}
          </span>
          {!sampleCall && sourceUrl ? <ActionLink href={sourceUrl} kind="source" provider={provider === "pumpfun" ? "pumpfun" : "external"}>Open call</ActionLink> : null}
          {calledAt ? <time dateTime={calledAt}>{formatDateTime(calledAt)}</time> : null}
        </footer>
      </div>
      <aside className="token-app-call-metrics" data-tone={provider === "fomo" ? pnlTone : "neutral"}>
        {provider === "fomo" ? (
          <>
            <span className="token-app-call-kicker">Author position · unrealized PnL</span>
            <strong>{unrealizedPnl === null ? "—" : signedMoney(unrealizedPnl)}</strong>
            <div className="token-app-call-metric-grid">
              <span><small>Realized PnL</small><b>{realizedPnl === null ? "—" : signedMoney(realizedPnl)}</b></span>
              <span><small>Holdings</small><b>{holdings === null ? "—" : money(holdings)}</b></span>
            </div>
            {providerDataAsOf ? <small className="token-app-call-asof">Position as of {formatDateTime(providerDataAsOf)}</small> : null}
          </>
        ) : (
          <>
            <span className="token-app-call-kicker">Callout market cap</span>
            <strong>{entryMarketCap === null ? "—" : money(entryMarketCap)}</strong>
          </>
        )}
      </aside>
    </article>
  );
}

function TokenEvidence({
  mint,
  ticker,
  value,
}: {
  mint: string;
  ticker: string;
  value: JsonObject;
}) {
  const measuredSignal = measuredSignalFromPublicItem(value);
  if (measuredSignal && (value.call || textValue(value.sourceCallKey))) {
    return (
      <MeasuredSignalCard
        mobileLayout="compact"
        signal={measuredSignal}
      />
    );
  }
  const media = arrayValue(value.media);
  const surfaces = arrayValue(value.surfaces)
    .map((surface) => objectValue(surface))
    .filter((surface) => Object.keys(surface).length > 0);
  const handle = textValue(value.handle, "source").replace(/^@/, "");
  const contentAuthor = textValue(value.contentAuthor, handle).replace(
    /^(?:x|telegram):/,
    "",
  );
  const platform = textValue(value.platform) === "telegram" ? "Telegram" : "X / Twitter";
  const sourceUrl = textValue(value.sourceUrl);
  const telegramPostUrl = surfaces.find((surface) => textValue(surface.platform) === "telegram")?.sourceUrl;
  const telegramChannel = /^https:\/\/(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{5,32})(?:\/|$)/i
    .exec(textValue(telegramPostUrl, sourceUrl))?.[1] || "";
  const channelHref = telegramChannel
    ? `/channels/telegram/${encodeURIComponent(telegramChannel)}`
    : undefined;
  const eventAt = textValue(value.eventAt);
  const evidenceMints = [mint, ...stringArray(value.mints)]
    .filter(Boolean)
    .map((entry) => ({ chainRef: textValue(value.chainRef), value: entry }));
  const evidenceTickers = [ticker, ...stringArray(value.tickers)].filter(Boolean);
  const postContext = objectValue(value.postContext);
  const parentContext = objectValue(postContext.parent);
  const postKind = textValue(postContext.kind, textValue(value.interactionType));
  const contentLabel = socialPostKindLabel(postKind);
  const relationship = postKind.trim().toLowerCase() === "quote" ? "Quote" : "Reply";
  const hasStoredRelationship = ["reply", "quote"].includes(postKind.trim().toLowerCase());
  return (
    <SocialSignalFrame
      parent={hasStoredRelationship ? {
        availability: textValue(parentContext.availability) === "available"
          ? "available"
          : "reference_only",
        author: textValue(parentContext.author) || null,
        displayName: textValue(parentContext.displayName, "Referenced account"),
        eventLabel: textValue(parentContext.eventAt)
          ? formatDateTime(parentContext.eventAt)
          : null,
        handle: textValue(parentContext.handle),
        imageUrl: textValue(parentContext.imageUrl) || null,
        sourceUrl: textValue(parentContext.sourceUrl) || null,
        text: textValue(parentContext.text) ? (
          <EvidenceEntityText
            accounts
            classNames={{ account: "tok tok-handle", mint: "tok tok-mint", ticker: "tok tok-ticker" }}
            mints={evidenceMints}
            text={textValue(parentContext.text)}
            tickers={evidenceTickers}
          />
        ) : null,
      } : null}
      relationship={relationship}
    >
      <PlainSocialPostCard
        mobileLayout="compact"
      actions={(
        <>
          <CopyTokenAddress address={mint} className="token-evidence-copy" label={shortAddress(mint)} />
          <ActionLink href={`https://gmgn.ai/sol/token/${encodeURIComponent(mint)}`} kind="market" provider="gmgn">GMGN</ActionLink>
          {channelHref ? <ActionLink href={channelHref} provider="dossier">Channel</ActionLink> : null}
          {surfaces.length ? surfaces.map((surface, index) => {
            const url = textValue(surface.sourceUrl);
            const surfacePlatform = textValue(surface.platform) === "telegram"
              ? "telegram"
              : "x";
            return url ? (
              <ActionLink
                href={url}
                key={`${url}:${index}`}
                kind="source"
                provider={surfacePlatform}
              >
                {surfacePlatform === "telegram" ? "Telegram" : "Post"}
              </ActionLink>
            ) : null;
          }) : sourceUrl ? (
            <ActionLink href={sourceUrl} kind="source" provider={platform === "Telegram" ? "telegram" : "x"}>
              {platform === "Telegram" ? "Telegram" : "Post"}
            </ActionLink>
          ) : null}
        </>
      )}
      authorHref={platform === "Telegram" && channelHref && contentAuthor.toLowerCase() === telegramChannel.toLowerCase()
        ? channelHref
        : textValue(value.canonicalActorKey).startsWith("x:")
          ? `/accounts/${encodeURIComponent(textValue(value.canonicalActorKey).slice(2))}`
          : platform === "X / Twitter"
            ? `/accounts/${encodeURIComponent(handle)}`
            : undefined}
      contentLabel={contentLabel}
      dateTime={eventAt || undefined}
      displayName={textValue(value.authorName, contentAuthor)}
      engagement={textValue(value.amplifier)
        ? `Amplified by ${textValue(value.amplifier)}`
        : (numberValue(value.engagement) ?? 0) > 0 || (numberValue(value.views) ?? 0) > 0
          ? `${displayNumber(value.views)} views · ${displayNumber(value.engagement)} engagement`
          : undefined}
      handle={contentAuthor}
      imageUrl={textValue(value.authorImageUrl) || null}
      media={media.length ? (
        <EvidenceMediaGallery
          items={media.map((item, index) => ({
            alt: `Source media ${index + 1} from @${handle}`,
            height: numberValue(item.height),
            url: textValue(item.url),
            width: numberValue(item.width),
          }))}
          label={`Source media from @${handle}`}
        />
      ) : undefined}
      platform={platform}
      text={(
        <EvidenceEntityText
          accounts
          classNames={{ account: "tok tok-handle", mint: "tok tok-mint", ticker: "tok tok-ticker" }}
          mints={evidenceMints}
          text={textValue(value.text, "Source text unavailable.")}
          tickers={evidenceTickers}
        />
      )}
      timestamp={formatDateTime(value.eventAt)}
      />
    </SocialSignalFrame>
  );
}

function socialPostKindLabel(value: string): string {
  const normalized = value.trim().toLowerCase().replaceAll("_", " ");
  if (normalized === "reply" || normalized === "replied") return "Reply";
  if (normalized === "quote" || normalized === "quoted" || normalized === "quote rt") return "Quote";
  if (normalized === "retweet" || normalized === "repost") return "Repost";
  if (normalized === "follow up" || normalized === "follow-up") return "Follow-up";
  return "Original post";
}

function TokenOnchainEvidence({
  mint,
  ticker,
  value,
}: {
  mint: string;
  ticker: string;
  value: JsonObject;
}) {
  const walletAddress = textValue(value.walletAddress);
  const walletHandle = textValue(value.walletHandle).replace(/^@/, "");
  const wallet = firstText(value.walletLabel, value.walletName) || shortAddress(walletAddress);
  const chainRef = textValue(value.chainRef, "solana:mainnet");
  const transactionHash = textValue(value.transactionHash);
  const nativeUnit = textValue(value.nativeUnit);
  const amountUsd = numberValue(value.amountUsd);
  const amountNumeric = numberValue(value.amountNumeric ?? value.tokenAmount);
  const marketCapUsd = numberValue(value.marketCapUsd);
  const marketCapSol = numberValue(value.marketCapSol);
  const roles = stringArray(value.walletRoles).slice(0, 3);
  const action = onchainAction(textValue(value.eventKind));
  if (!action) return null;
  const note = [
    roles.length ? roles.join(" · ") : null,
    chainRef === "solana:mainnet" ? "Solana" : chainRef,
    textValue(value.source, "pf-volume-check"),
  ].filter(Boolean).join(" · ");

  return (
    <OnchainActivity
      action={action}
      actions={(
        <>
          {walletHandle ? <ActionLink href={`/accounts/${encodeURIComponent(walletHandle)}`}>Account</ActionLink> : null}
          {transactionHash ? <ActionLink href={transactionExplorerUrl(chainRef, transactionHash)} kind="explorer" provider={providerForChainExplorer(chainRef)}>Transaction</ActionLink> : null}
        </>
      )}
      amount={amountUsd !== null
        ? money(amountUsd)
        : amountNumeric !== null
          ? `${formatTokenAmount(amountNumeric)}${nativeUnit ? ` ${nativeUnit}` : ""}`
          : "amount not supplied"}
      asset={ticker ? `$${ticker}` : shortAddress(mint)}
      marketCap={marketCapUsd !== null
        ? money(marketCapUsd)
        : marketCapSol !== null
          ? `${formatTokenAmount(marketCapSol)} SOL`
          : "—"}
      note={note}
      timestamp={formatDateTime(value.eventAt)}
      wallet={wallet}
      walletHandle={walletHandle || null}
      walletHref={walletHandle ? `/accounts/${encodeURIComponent(walletHandle)}` : null}
      walletImageUrl={textValue(value.walletImageUrl) || null}
    />
  );
}

function tokenMarketEvidenceLabel(market: JsonObject): string {
  const provider = textValue(market.source, "stored event-time evidence").toUpperCase();
  const mode = textValue(market.snapshotMode);
  const delta = numberValue(market.eventDeltaSeconds);
  const distance = delta === null
    ? ""
    : ` · ${delta < 60 ? `${Math.round(Math.abs(delta))}s` : `${Math.round(Math.abs(delta) / 60)}m`} from post`;
  if (mode === "historical_reconstructed") {
    return `${provider} ${textValue(market.candleResolution, "1m")} historical candle${distance}`;
  }
  if (mode === "r2_event_time" || mode === "volume_event_time") {
    return `${provider} exact event-time snapshot${distance}`;
  }
  return [provider, mode.replaceAll("_", " ")].filter(Boolean).join(" · ");
}

function HolderMetric({ label, value }: { label: string; value: string }) {
  return <span data-available={value !== "—"}><small>{label}</small><strong>{value}</strong></span>;
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const parsed = textValue(value);
    if (parsed) return parsed;
  }
  return "";
}

function xAccountHandle(value: string): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== "x.com" && host !== "twitter.com") return "";
    const handle = url.pathname.split("/").filter(Boolean)[0]?.replace(/^@/, "") ?? "";
    return /^[A-Za-z0-9_]{1,15}$/.test(handle) ? `@${handle}` : "";
  } catch {
    return "";
  }
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => textValue(item)).filter(Boolean)
    : [];
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = numberValue(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

type SocialTone = "negative" | "neutral" | "positive" | "unknown";

function classifyTone(value: string): SocialTone {
  const normalized = value.toLowerCase().replaceAll("_", " ").trim();
  if (!normalized || ["unknown", "unclassified", "not inferred"].includes(normalized)) return "unknown";
  if (["negative", "bearish", "cautionary", "criticism", "warning", "hate", "scam", "rug", "fud", "skepticism"].some((term) => normalized.includes(term))) return "negative";
  if (["positive", "bullish", "support", "promotion", "confirmation", "optimistic"].some((term) => normalized.includes(term))) return "positive";
  return "neutral";
}

function displayNumber(value: unknown): string {
  const number = numberValue(value);
  return number === null ? "0" : new Intl.NumberFormat("en-US").format(number);
}

function formatDateTime(value: unknown): string {
  const parsed = Date.parse(textValue(value));
  if (!Number.isFinite(parsed)) return "Time pending";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(parsed);
}

function money(value: unknown): string {
  const parsed = numberValue(value);
  if (parsed === null) return "—";
  if (Math.abs(parsed) >= 1_000_000) return `$${(parsed / 1_000_000).toFixed(2)}M`;
  if (Math.abs(parsed) >= 1_000) return `$${(parsed / 1_000).toFixed(2)}K`;
  return `$${parsed.toFixed(2)}`;
}

function signedMoney(value: number): string {
  return `${value < 0 ? "−" : value > 0 ? "+" : ""}${money(Math.abs(value))}`;
}

function callAvatarLabel(author: string): string {
  const words = author.trim().split(/\s+/);
  return words.length > 1 ? `${words[0][0]}${words[1][0]}`.toUpperCase() : author.slice(0, 2).toUpperCase();
}

function marketCapValue(usd: unknown, sol: unknown): string {
  if (numberValue(usd) !== null) return money(usd);
  const solValue = numberValue(sol);
  return solValue === null ? "—" : `${formatTokenAmount(solValue)} SOL MC`;
}

function moneyOptional(value: unknown): string | undefined {
  return numberValue(value) === null ? undefined : money(value);
}

function price(value: unknown): string {
  const parsed = numberValue(value);
  if (parsed === null) return "—";
  return `$${parsed.toLocaleString("en-US", { maximumSignificantDigits: 8 })}`;
}

function marketPercent(value: unknown): string {
  const parsed = numberValue(value);
  return parsed === null ? "—" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(parsed)}%`;
}

function marketLaunchpad(value: unknown): string {
  const raw = textValue(value);
  if (raw.toLowerCase() === "pump") return "Pump.fun";
  const readable = raw.replaceAll("_", " ");
  return readable ? readable[0].toUpperCase() + readable.slice(1) : "—";
}

function multiple(value: unknown): string {
  const parsed = numberValue(value);
  return parsed === null ? "—" : `${parsed.toFixed(parsed >= 10 ? 1 : 2)}x`;
}

function multipleOptional(value: unknown): string | undefined {
  return numberValue(value) === null ? undefined : multiple(value);
}

function formatTokenAmount(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(value);
}

type OnchainAction =
  | "buy"
  | "sell"
  | "transfer_in"
  | "transfer_out"
  | "supply_allocation"
  | "fee_recipient_changed"
  | "creator_fee_paid"
  | "commission_redirected"
  | "pre_promotion_buy"
  | "post_promotion_sell";

function onchainAction(value: string): OnchainAction | null {
  const allowed: OnchainAction[] = [
    "buy",
    "sell",
    "transfer_in",
    "transfer_out",
    "supply_allocation",
    "fee_recipient_changed",
    "creator_fee_paid",
    "commission_redirected",
    "pre_promotion_buy",
    "post_promotion_sell",
  ];
  return allowed.includes(value as OnchainAction) ? value as OnchainAction : null;
}

function isEvmAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value.trim());
}

function tokenChainDestination(chainRef: string, address: string) {
  const encoded = encodeURIComponent(address);
  if (chainRef === "solana:mainnet") return {
    label: "Solana",
    explorerLabel: "Solscan",
    explorerUrl: `https://solscan.io/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/sol/token/${encoded}`,
    dexscreenerUrl: `https://dexscreener.com/solana/${encoded}`,
  };
  if (chainRef === "eip155:1") return {
    label: "Ethereum",
    explorerLabel: "Etherscan",
    explorerUrl: `https://etherscan.io/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/eth/token/${encoded}`,
    dexscreenerUrl: `https://dexscreener.com/ethereum/${encoded}`,
  };
  if (chainRef === "eip155:56") return {
    label: "BNB Smart Chain",
    explorerLabel: "BscScan",
    explorerUrl: `https://bscscan.com/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/bsc/token/${encoded}`,
    dexscreenerUrl: `https://dexscreener.com/bsc/${encoded}`,
  };
  if (chainRef === "eip155:8453") return {
    label: "Base",
    explorerLabel: "BaseScan",
    explorerUrl: `https://basescan.org/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/base/token/${encoded}`,
    dexscreenerUrl: `https://dexscreener.com/base/${encoded}`,
  };
  if (chainRef === "eip155:4663") return {
    label: "Robinhood Chain",
    explorerLabel: "Blockscout",
    explorerUrl: `https://robinhoodchain.blockscout.com/token/${encoded}`,
    gmgnUrl: null,
    dexscreenerUrl: `https://dexscreener.com/search?q=${encoded}`,
  };
  return {
    label: chainRef === "eip155:unknown" ? "EVM · chain resolving" : chainRef,
    explorerLabel: "Explorer",
    explorerUrl: null,
    gmgnUrl: null,
    dexscreenerUrl: `https://dexscreener.com/search?q=${encoded}`,
  };
}

function transactionExplorerUrl(chainRef: string, hash: string): string {
  if (chainRef === "solana:mainnet") return `https://solscan.io/tx/${encodeURIComponent(hash)}`;
  if (chainRef === "eip155:1") return `https://etherscan.io/tx/${encodeURIComponent(hash)}`;
  if (chainRef === "eip155:56") return `https://bscscan.com/tx/${encodeURIComponent(hash)}`;
  if (chainRef === "eip155:8453") return `https://basescan.org/tx/${encodeURIComponent(hash)}`;
  if (chainRef === "eip155:4663") return `https://robinhoodchain.blockscout.com/tx/${encodeURIComponent(hash)}`;
  return `https://solscan.io/tx/${encodeURIComponent(hash)}`;
}

function formatMetric(value: number | null, suffix: string): string {
  if (value === null) return "—";
  const decimals = Math.abs(value % 1) > .05 ? 1 : 0;
  return `${value.toFixed(decimals)}${suffix}`;
}

function formatIntegerMetric(value: number | null): string {
  return value === null ? "—" : Math.round(value).toLocaleString("en-US");
}

function shortAddress(value: string): string {
  return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value || "Wallet";
}
