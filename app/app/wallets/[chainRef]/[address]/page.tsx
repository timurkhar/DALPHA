import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EntityAvatar } from "@/components/entity-avatar";
import { CopyTokenAddress } from "@/components/copy-token-address";
import { AgentConclusions, EmptyState, StateStrip } from "@/components/public-views";
import {
  ActionBar,
  ActionLink,
  SemanticBadge,
} from "@/components/product-ui/product-ui";
import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";
import { publicApiFetchResult } from "@/lib/api";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import { publicWalletPerformance } from "@/lib/wallet-performance";

import styles from "../../wallets.module.css";

export async function generateMetadata({ params }: { params: Promise<{ chainRef: string; address: string }> }): Promise<Metadata> {
  const address = decodeURIComponent((await params).address);
  const label = address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-5)}` : address;
  return { title: label ? `Wallet ${label}` : "Wallet dossier" };
}

export default async function WalletPage({ params }: { params: Promise<{ chainRef: string; address: string }> }) {
  const { chainRef, address } = await params;
  const chainSegment = safelyDecodeSegment(chainRef);
  const normalizedChainRef = chainSegment === "solana-mainnet" ? "solana:mainnet" : chainSegment;
  const normalizedAddress = safelyDecodeSegment(address);
  if (
    normalizedChainRef !== "solana:mainnet"
    || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(normalizedAddress)
  ) notFound();
  const result = await publicApiFetchResult<JsonObject>(
    `/api/public/v1/wallets/solana:mainnet/${encodeURIComponent(normalizedAddress)}`,
    { revalidateSeconds: 0, timeoutMs: 10_000 },
  );
  if (result.state === "not-found") notFound();
  if (result.state === "unavailable") {
    return <WalletUnavailable address={normalizedAddress} />;
  }

  const payload = result.data;
  const state = objectValue(payload.state);
  const identity = objectValue(payload.identity);
  const account = objectValue(payload.account);
  const score = objectValue(payload.score);
  const performance = publicWalletPerformance(payload.performance);
  const flow = objectValue(payload.flow);
  const passport = objectValue(payload.passport);
  const activity = objectValue(payload.activity);
  const agentEvidence = objectValue(payload.agentEvidence);
  const publishedSignals = arrayValue(payload.publishedSignals);
  const sources = arrayValue(payload.sources);
  const links = objectValue(payload.links);
  const handle = textValue(identity.handle, textValue(account.handle)).replace(/^@/, "");
  const accountProfileState = textValue(account.profileState, handle ? "identity_only" : "");
  const accountIdentityOnly = accountProfileState === "identity_only";
  const accountHref = textValue(account.href, handle ? `/accounts/${handle}` : "");
  const accountSourceUrl = textValue(account.sourceUrl, handle ? `https://x.com/${handle}` : "");
  const label = textValue(identity.label) || textValue(account.displayName) || shortAddress(normalizedAddress);
  const measured = payload.available !== false;
  const dataAsOf = payload.dataAsOf ?? activity.lastSeenAt ?? agentEvidence.lastObservedAt;
  const snapshotLabel = snapshotState(textValue(state.freshness, textValue(payload.freshness)));
  const labels = stringArray(identity.labels).slice(0, 5);
  const pnl = performance.pnl;
  const realized = performance.realized;
  const winrate = performance.winrate;
  const finalScore = numberValue(score.final);
  const explorerUrl = textValue(links.solscan)
    || `https://solscan.io/account/${encodeURIComponent(normalizedAddress)}`;

  return (
    <div className={`page-content ${styles.dossierPage}`}>
      <Link className={`link-pill muted report-back-link ${styles.dossierBack}`} href="/wallets">Back to wallets</Link>

      <header className={styles.dossierHero}>
        <div className={styles.dossierIdentity}>
          <EntityAvatar
            alt={handle ? `Avatar for @${handle}` : `Wallet ${shortAddress(normalizedAddress)}`}
            className={styles.dossierAvatar}
            imageUrl={textValue(account.imageUrl) || null}
            label={(handle || label || normalizedAddress).slice(0, 2).toUpperCase()}
            loading="eager"
            seed={handle ? `account:${handle}` : `wallet:${normalizedAddress}`}
            shape={handle ? "circle" : "square"}
          />
          <div className={styles.dossierCopy}>
            <div className={styles.dossierBadges}>
              <SemanticBadge tone={measured ? "positive" : "neutral"}>{measured ? "Measured profile" : "Evidence only"}</SemanticBadge>
              {handle ? <SemanticBadge tone="account">{accountIdentityOnly ? "X identity" : "DALPHA profile"}</SemanticBadge> : null}
              {labels.map((value) => <SemanticBadge key={value} tone={walletLabelTone(value)}>{walletLabelCaption(value)}</SemanticBadge>)}
            </div>
            <h1>{label}</h1>
            {handle && accountHref ? (
              <Link className={styles.linkedAccount} href={accountHref}>
                <span>@{handle}</span>
                <small>{accountIdentityOnly ? "Open linked identity" : "Open DALPHA source profile"}</small>
              </Link>
            ) : null}
            <p><span>Solana</span><code title={normalizedAddress}>{normalizedAddress}</code></p>
          </div>
        </div>
        <ActionBar ariaLabel="Wallet source actions">
          <CopyTokenAddress
            address={normalizedAddress}
            ariaLabel="Copy wallet address"
            className={styles.walletCopy}
            label="Copy address"
          />
          {accountHref ? <ActionLink href={accountHref}>Account profile</ActionLink> : null}
          {accountSourceUrl ? <ActionLink href={accountSourceUrl} kind="source" provider="x">X profile</ActionLink> : null}
          <ActionLink href={explorerUrl} kind="explorer" provider="solscan">Solscan</ActionLink>
          {textValue(links.gmgn) ? <ActionLink href={textValue(links.gmgn)} kind="market" provider="gmgn">GMGN</ActionLink> : null}
        </ActionBar>
      </header>

      <StateStrip
        availability={textValue(payload.availability, measured ? "available" : "unmeasured")}
        coverage={textValue(state.coverage, measured ? "measured" : "unmeasured")}
        freshness={textValue(state.freshness, textValue(payload.freshness, "unknown"))}
        dataAsOf={dataAsOf ?? objectValue(sources[0]).dataAsOf}
      />

      <section aria-label="Wallet profile status" className={styles.snapshotLine}>
        <div><i data-tone={measured ? "measured" : "unmeasured"} /><strong>{snapshotLabel}</strong><span>Updated {formatDateTime(dataAsOf)}</span></div>
        <small>{accountIdentityOnly ? "Wallet identity available · account analysis pending" : ""}</small>
      </section>

      <section aria-label="Wallet performance summary" className={styles.performanceRail}>
        <WalletMetric label="Profile score" note="out of 100" priority tone={scoreTone(finalScore)} value={finalScore === null ? "—" : String(Math.round(finalScore))} />
        <WalletMetric label="PnL" note={performance.state === "insufficient_sample" ? "sample unavailable" : "measured return"} tone={pnlTone(pnl)} value={formatPnl(pnl)} />
        <WalletMetric label="Realized PnL" note={performance.state === "insufficient_sample" ? "sample unavailable" : "realized result"} tone={realizedTone(realized)} value={formatCurrency(realized)} />
        <WalletMetric label="Win rate" note="measured sample" tone={winrateTone(winrate)} value={formatPercent(winrate)} />
        <WalletMetric label="Trades" note="stored activity" value={formatInteger(flow.tradeCount)} />
        <WalletMetric label="Volume" note="observed flow" value={formatSol(flow.solVolume)} />
      </section>

      <section className={styles.dossierSection}>
        <header><div><h2>Performance profile</h2></div></header>
        <div className={styles.detailGrid}>
          <DetailCell label="Trading" value={formatScore(score.trading)} />
          <DetailCell label="Capital" value={formatScore(score.capital)} />
          <DetailCell label="Activity" value={formatScore(score.activity)} />
          <DetailCell label="Confidence" value={formatScore(score.confidence)} />
          <DetailCell label="Reputation" value={formatScore(score.reputation)} />
          <DetailCell label="Risk penalty" value={formatScore(score.riskPenalty)} />
        </div>
      </section>

      <AgentConclusions
        availability={textValue(payload.availability, measured ? "available" : "unmeasured")}
        dataAsOf={agentEvidence.lastObservedAt ?? dataAsOf}
        freshness={textValue(state.freshness, textValue(payload.freshness, "unknown"))}
        title="Wallet insights"
        value={publishedSignals}
      />

      <section className={styles.dossierSection}>
        <header><div><h2>Wallet activity</h2><p>Trading activity and wallet data</p></div></header>
        <div className={styles.detailGrid}>
          <DetailCell label="Buys / sells" value={`${formatInteger(flow.buyCount)} / ${formatInteger(flow.sellCount)}`} />
          <DetailCell label="Buy volume" value={formatSol(flow.buySol)} />
          <DetailCell label="Sell volume" value={formatSol(flow.sellSol)} />
          <DetailCell label="SOL balance" value={formatSol(passport.solBalance)} />
          <DetailCell label="Stable balance" value={formatCurrency(passport.stableUsd)} />
          <DetailCell label="Token accounts" value={formatInteger(passport.tokenAccounts)} />
        </div>
      </section>

      <section className={styles.dossierSection}>
        <header><div><h2>Evidence history</h2><p>When this wallet was observed and how much stored evidence supports the profile.</p></div></header>
        <div className={styles.detailGrid}>
          <DetailCell label="Evidence packs" value={formatInteger(agentEvidence.evidencePackCount)} />
          <DetailCell label="Observations" value={formatInteger(agentEvidence.observationCount)} />
          <DetailCell label="Times seen" value={formatInteger(activity.timesSeen)} />
          <DetailCell label="First observed" value={formatDateTime(agentEvidence.firstObservedAt ?? activity.firstSeenAt)} />
          <DetailCell label="Last observed" value={formatDateTime(agentEvidence.lastObservedAt ?? activity.lastSeenAt)} />
          <DetailCell label="Wallet data updated" value={formatDateTime(passport.checkedAt)} />
        </div>
      </section>

      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / WALLET DOSSIER" />
    </div>
  );
}

function WalletUnavailable({ address }: { address: string }) {
  return (
    <div className={`page-content ${styles.dossierPage}`}>
      <Link className={`link-pill muted report-back-link ${styles.dossierBack}`} href="/wallets">Back to wallets</Link>
      <header className={styles.dossierHero}>
        <div className={styles.dossierIdentity}>
          <EntityAvatar alt={`Wallet ${shortAddress(address)}`} className={styles.dossierAvatar} label={address.slice(0, 2)} seed={`wallet:${address}`} shape="square" />
          <div className={styles.dossierCopy}><h1>{shortAddress(address)}</h1><p><span>Solana</span><code>{address}</code></p></div>
        </div>
      </header>
      <StateStrip availability="unavailable" coverage="unavailable" freshness="unknown" dataAsOf={null} />
      <section className={styles.dossierSection}><EmptyState>Wallet data is temporarily unavailable.</EmptyState></section>
      <AgentConclusions availability="unavailable" freshness="unknown" title="Wallet insights" value={[]} />
      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / WALLET DOSSIER" />
    </div>
  );
}

function WalletMetric({ label, note, priority = false, tone = "neutral", value }: { label: string; note: string; priority?: boolean; tone?: string; value: string }) {
  return <div data-priority={priority ? "true" : undefined} data-tone={tone}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function DetailCell({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}

function safelyDecodeSegment(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function shortAddress(value: string) {
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value || "Wallet";
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.map((item) => textValue(item)).filter(Boolean) : [];
}

function snapshotState(freshness: string) {
  if (freshness === "fresh") return "Current profile";
  if (freshness === "stale") return "Historical snapshot";
  return "Stored profile";
}

function formatScore(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : `${Math.round(number)} / 100`;
}

function formatInteger(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(number);
}

function formatPnl(value: number | null) {
  if (value === null) return "—";
  const percent = value * 100;
  return `${percent > 0 ? "+" : ""}${percent.toFixed(Math.abs(percent) >= 100 ? 0 : 1)}%`;
}

function formatPercent(value: number | null) {
  if (value === null) return "—";
  const percent = value <= 1 ? value * 100 : value;
  return `${percent.toFixed(percent >= 10 ? 1 : 2)}%`;
}

function formatCurrency(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(number);
}

function formatSol(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(number)} SOL`;
}

function formatDateTime(value: unknown) {
  const numeric = numberValue(value);
  const timestamp = numeric !== null && numeric > 0 && numeric < 10_000_000_000
    ? numeric * 1_000
    : numeric;
  const parsed = new Date(timestamp ?? textValue(value));
  return Number.isNaN(parsed.getTime())
    ? "Not observed"
    : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(parsed);
}

function pnlTone(value: number | null) { return value === null || value === 0 ? "neutral" : value > 0 ? "positive" : "negative"; }
function realizedTone(value: number | null) { return value === null || value === 0 ? "neutral" : value > 0 ? "positive" : "negative"; }
function winrateTone(value: number | null) { return value === null ? "neutral" : (value > 1 ? value / 100 : value) >= .6 ? "positive" : (value > 1 ? value / 100 : value) >= .45 ? "warning" : "negative"; }
function scoreTone(value: number | null) { return value === null ? "neutral" : value >= 70 ? "positive" : value >= 45 ? "warning" : "negative"; }

function walletLabelTone(value: string): "account" | "positive" | "warning" | "negative" | "neutral" {
  const label = value.toLowerCase();
  if (label.includes("kol")) return "account";
  if (label.includes("smart")) return "positive";
  if (label.includes("dev") || label.includes("creator")) return "warning";
  if (label.includes("risk") || label.includes("bot")) return "negative";
  return "neutral";
}

function walletLabelCaption(value: string) {
  const normalized = value.replaceAll("_", " ").replaceAll("-", " ");
  return normalized.toLowerCase() === "kol" ? "KOL" : normalized.replace(/\b\w/g, (character) => character.toUpperCase());
}
