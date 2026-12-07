import Link from "next/link";
import type { Metadata } from "next";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";

import { CopyTokenAddress } from "@/components/copy-token-address";
import { EntityAvatar } from "@/components/entity-avatar";
import { ActionBar, ActionLink } from "@/components/product-ui/product-ui";
import { AgentConclusions } from "@/components/public-views";
import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";
import { publicApiFetchResult } from "@/lib/api";
import { ChainMark } from "@/components/chain-mark";
import { chainDisplayName, tokenHrefForChain } from "@/lib/chain-identity";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import { providerForChainExplorer } from "@/lib/provider-destinations";
import styles from "./ticker-dossier.module.css";

export async function generateMetadata({ params }: { params: Promise<{ identifier: string }> }): Promise<Metadata> {
  const ticker = decodeURIComponent((await params).identifier).replace(/^\$/, "").toUpperCase().slice(0, 32);
  return { title: ticker ? `$${ticker}` : "Ticker research" };
}

export default async function TickerPage({ params }: { params: Promise<{ identifier: string }> }) {
  const { identifier } = await params;
  const cleanTicker = decodeURIComponent(identifier).replace(/^\$/, "").toUpperCase();
  const result = await publicApiFetchResult<JsonObject>(
    `/api/public/v1/tickers/${encodeURIComponent(cleanTicker)}`,
    { revalidateSeconds: 0 },
  );
  const unresolvedTicker = result.state === "not-found";
  const projectionUnavailable = result.state === "unavailable";
  const payload = result.state === "ok" ? result.data : {
    availability: unresolvedTicker ? "available" : "unavailable",
    entity: { kind: "ticker", ticker: cleanTicker },
    resolution: { state: "unresolved", candidateCount: 0, candidates: [] },
    pvp: { state: "unresolved", leaderMint: null, leaderChainRef: null, leaderAssetKey: null },
    publishedSignals: [],
    state: { coverage: "unavailable", freshness: "unknown" },
    sources: [],
  };
  const entity = objectValue(payload.entity);
  const resolution = objectValue(payload.resolution);
  const pvp = objectValue(payload.pvp);
  const state = objectValue(payload.state);
  const sources = arrayValue(payload.sources);
  const candidates = arrayValue(resolution.candidates);
  const publishedSignals = arrayValue(payload.publishedSignals);
  const ticker = textValue(entity.ticker, cleanTicker).replace(/^\$/, "");
  const leaderMint = textValue(pvp.leaderMint) || textValue(candidates[0]?.mint);
  const leaderChainRef = textValue(pvp.leaderChainRef) || textValue(candidates[0]?.chainRef, "solana:mainnet");
  const leaderAssetKey = textValue(pvp.leaderAssetKey) || `${leaderChainRef.toLowerCase()}:${leaderMint.toLowerCase()}`;
  const leader = candidates.find((candidate) => candidateAssetKey(candidate) === leaderAssetKey) ?? candidates[0] ?? null;
  const evidenceCount = candidates.reduce((sum, candidate) => sum + (numberValue(candidate.evidenceCount) ?? 0), 0);
  const dataAsOf = candidates.reduce((latest, candidate) => {
    const value = textValue(candidate.dataAsOf);
    return value > latest ? value : latest;
  }, "");
  const hasCandidates = candidates.length > 0;
  const isComparison = candidates.length > 1;

  return (
    <div className={`page-content token-research-page ${styles.page}`}>
      <Link className={`link-pill back-link ${styles.backLink}`} href="/hot-motion">Back to Hot Motion</Link>

      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <span>Crypto ticker identity</span>
          <h1>${ticker}</h1>
          <p>Compare tokens using the same ticker.</p>
        </div>
        <div className={styles.heroState} data-resolved={hasCandidates ? "true" : "false"}>
          <strong>{projectionUnavailable ? "Comparison unavailable" : isComparison ? `${candidates.length} ticker matches` : hasCandidates ? "One supported contract" : "Identity resolving"}</strong>
          <span>{projectionUnavailable ? "No unresolved identity has been inferred" : dataAsOf ? `Updated ${timeAgo(dataAsOf)}` : "Waiting for a verified contract link"}</span>
        </div>
      </header>

      {hasCandidates ? (
        <>
          <section className={styles.summary} aria-label="Ticker identity summary">
            <TickerMetric label="Best supported" value={leader ? `$${textValue(leader.symbol, ticker).replace(/^\$/, "")}` : "—"} note={leader ? textValue(leader.name, "Exact token") : "Still resolving"} />
            <TickerMetric label="Ticker matches" value={String(candidates.length)} note="tokens using this ticker" />
            <TickerMetric label="Linked posts" value={formatNumber(evidenceCount)} note="linked posts" />
            <TickerMetric label="Last checked" value={dataAsOf ? timeAgo(dataAsOf) : "Recently"} note="last checked" />
          </section>

          <section className={styles.arena}>
            <div className={styles.sectionHeading}>
              <div>
                <span>{isComparison ? "Contract PVP" : "Supported identity"}</span>
                <h2>{isComparison ? "Which contract has the strongest case right now?" : `The contract currently supported for $${ticker}`}</h2>
              </div>
              {isComparison ? <small>{candidates.length} tokens</small> : null}
            </div>
            <div aria-hidden="true" className={styles.candidateHead} data-comparison={isComparison ? "true" : "false"}>
              {isComparison ? <span>PVP</span> : null}
              <span>Contract</span>
              <span>Support</span>
              <span>Evidence</span>
              <span>Market</span>
            </div>
            <div className={styles.candidateList}>
              {candidates.map((candidate, index) => (
                <CandidateRow
                  candidate={candidate}
                  isComparison={isComparison}
                  isLeader={candidateAssetKey(candidate) === leaderAssetKey}
                  key={candidateAssetKey(candidate) || String(index)}
                  rank={numberValue(candidate.pvpRank) ?? index + 1}
                  ticker={ticker}
                />
              ))}
            </div>
          </section>
        </>
      ) : (
        <section className={styles.resolutionPending} data-unavailable={projectionUnavailable ? "true" : "false"}>
          <div className={styles.pendingIcon}><MagnifyingGlassIcon size={21} /></div>
          <div>
            <span>{projectionUnavailable ? "Projection unavailable" : "Still resolving"}</span>
            <h2>{projectionUnavailable ? `Stored identity for $${ticker} could not be read.` : `We haven't linked $${ticker} to an exact token yet.`}</h2>
            <p>{projectionUnavailable
              ? "We couldn’t load the tokens using this ticker. Please try again later."
              : "The ticker has been observed, but no contract has cleared the identity check. This page will fill automatically once the link is verified."}</p>
          </div>
          <Link href="/hot-motion">Return to current motion</Link>
        </section>
      )}

      <AgentConclusions
        availability={projectionUnavailable ? "unavailable" : "available"}
        dataAsOf={dataAsOf || objectValue(sources[0]).dataAsOf}
        freshness={textValue(state.freshness, projectionUnavailable ? "unknown" : "stored")}
        title="DALPHA comparison"
        value={publishedSignals}
      />

      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / TOKEN IDENTITY" />
    </div>
  );
}

function TickerMetric({ label, note, value }: { label: string; note: string; value: string }) {
  return <div className={styles.metric}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function CandidateRow({ candidate, isComparison, isLeader, rank, ticker }: { candidate: JsonObject; isComparison: boolean; isLeader: boolean; rank: number; ticker: string }) {
  const mint = textValue(candidate.mint);
  const chainRef = textValue(candidate.chainRef, "solana:mainnet");
  const destination = tokenChainDestination(chainRef, mint);
  const journey = objectValue(candidate.marketJourney);
  const marketCap = numberValue(journey.current_market_cap_usd);
  const liquidity = numberValue(journey.liquidity_usd);
  const holders = numberValue(journey.holder_count);
  const volume24h = numberValue(candidate.volume24hUsd) ?? numberValue(journey.volume_24h_usd);
  const evidence = numberValue(candidate.evidenceCount) ?? 0;
  const independentSources = numberValue(candidate.independentSources);
  const confidence = numberValue(candidate.confidence);
  const symbol = textValue(candidate.symbol, ticker).replace(/^\$/, "");
  const name = textValue(candidate.name, `$${symbol}`);
  const imageUrl = textValue(candidate.imageUrl);
  const tokenHref = tokenHrefForChain(chainRef, mint);
  const marketMetrics = [
    marketCap !== null ? { label: "Market cap", value: formatCurrency(marketCap) } : null,
    volume24h !== null ? { label: "24h volume", value: formatCurrency(volume24h) } : null,
    liquidity !== null ? { label: "Liquidity", value: formatCurrency(liquidity) } : null,
    holders !== null ? { label: "Holders", value: formatNumber(holders) } : null,
  ].filter((item): item is { label: string; value: string } => item !== null);
  const identityScore = confidence === null ? "Confirmed" : `${Math.round(confidence * 100)}%`;
  const displayName = name.startsWith("$") || name.toLowerCase() === symbol.toLowerCase() ? "" : name;

  return (
    <article className={styles.candidate} data-leader={isLeader ? "true" : "false"}>
      {isComparison ? (
        <div className={styles.rank} data-tier={rank === 1 ? "leader" : rank === 2 ? "rival" : "field"}>
          <i aria-hidden="true"><span /></i>
          <strong>{String(rank).padStart(2, "0")}</strong>
          {rank <= 2 ? <small>{rank === 1 ? "Lead" : "Rival"}</small> : null}
        </div>
      ) : null}
      <div className={styles.identity}>
        <EntityAvatar className={styles.tokenMark} imageUrl={imageUrl} label={symbol.slice(0, 2).toUpperCase()} seed={`token:${chainRef}:${mint}`} />
        <div className={styles.identityCopy}>
          <div className={styles.identityTitle}>
            <strong>${symbol}</strong>
            <code><ChainMark chainRef={chainRef} size={11} />{chainDisplayName(chainRef)}</code>
            <CopyTokenAddress address={mint} className={styles.contractCopy} label={shortMint(mint)} showActionLabel={false} showTitle={false} />
          </div>
          {displayName ? <span className={styles.tokenName}>{displayName}</span> : null}
        </div>
        <div className={styles.identityLinks}>
          <ActionBar ariaLabel={`Open $${symbol} contract sources`}>
            <ActionLink ariaLabel="Dossier" href={tokenHref} provider="dossier">Dossier</ActionLink>
            {destination.gmgnUrl ? <ActionLink ariaLabel="GMGN" href={destination.gmgnUrl} kind="market" provider="gmgn">GMGN</ActionLink> : null}
            <ActionLink ariaLabel="DEX" href={destination.dexscreenerUrl} kind="market" provider="dexscreener">DEX</ActionLink>
            {destination.explorerUrl ? <ActionLink ariaLabel={destination.explorerLabel} href={destination.explorerUrl} kind="explorer" provider={providerForChainExplorer(chainRef)}>{destination.explorerLabel}</ActionLink> : null}
          </ActionBar>
        </div>
      </div>
      <div className={styles.support} data-leader={isLeader ? "true" : "false"}>
        <strong>{identityScore}</strong>
        <small>{confidence === null ? "identity confirmed" : "identity match"}</small>
        <span>{isLeader ? "Best supported" : "Alternative"}</span>
      </div>
      <div className={styles.evidenceMetrics}>
        <span><strong>{formatNumber(evidence)}</strong><small>linked posts</small></span>
        <span><strong>{independentSources === null ? "—" : formatNumber(independentSources)}</strong><small>independent sources</small></span>
      </div>
      <div className={styles.marketMetrics} data-empty={marketMetrics.length ? "false" : "true"}>
        {marketMetrics.length
          ? marketMetrics.map((metric) => <span key={metric.label}><strong>{metric.value}</strong><small>{metric.label}</small></span>)
          : <span className={styles.marketPending}>Market snapshot pending</span>}
      </div>
    </article>
  );
}

function candidateAssetKey(candidate: JsonObject): string {
  const chainRef = textValue(candidate.chainRef, "solana:mainnet").trim().toLowerCase();
  const mint = textValue(candidate.mint).trim().toLowerCase();
  return `${chainRef}:${mint}`;
}

function tokenChainDestination(chainRef: string, address: string) {
  chainRef = chainRef.trim().toLowerCase();
  const encoded = encodeURIComponent(address);
  if (chainRef === "solana:mainnet") return {
    explorerLabel: "Solscan", explorerUrl: `https://solscan.io/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/sol/token/${encoded}`, dexscreenerUrl: `https://dexscreener.com/solana/${encoded}`,
  };
  if (chainRef === "eip155:1") return {
    explorerLabel: "Etherscan", explorerUrl: `https://etherscan.io/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/eth/token/${encoded}`, dexscreenerUrl: `https://dexscreener.com/ethereum/${encoded}`,
  };
  if (chainRef === "eip155:56") return {
    explorerLabel: "BscScan", explorerUrl: `https://bscscan.com/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/bsc/token/${encoded}`, dexscreenerUrl: `https://dexscreener.com/bsc/${encoded}`,
  };
  if (chainRef === "eip155:8453") return {
    explorerLabel: "BaseScan", explorerUrl: `https://basescan.org/token/${encoded}`,
    gmgnUrl: `https://gmgn.ai/base/token/${encoded}`, dexscreenerUrl: `https://dexscreener.com/base/${encoded}`,
  };
  if (chainRef === "eip155:4663") return {
    explorerLabel: "Blockscout", explorerUrl: `https://robinhoodchain.blockscout.com/token/${encoded}`,
    gmgnUrl: null, dexscreenerUrl: `https://dexscreener.com/search?q=${encoded}`,
  };
  return {
    explorerLabel: "Explorer", explorerUrl: null, gmgnUrl: null,
    dexscreenerUrl: `https://dexscreener.com/search?q=${encoded}`,
  };
}

function shortMint(value: string) {
  return value.length > 20 ? `${value.slice(0, 8)}…${value.slice(-7)}` : value;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

function formatCurrency(value: number | null) {
  if (value === null) return "—";
  if (value >= 1_000_000) return `$${formatNumber(value / 1_000_000)}M`;
  if (value >= 1_000) return `$${formatNumber(value / 1_000)}K`;
  return `$${formatNumber(value)}`;
}

function timeAgo(value: string) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "recently";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}
