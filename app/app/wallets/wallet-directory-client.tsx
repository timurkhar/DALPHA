"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Check, Copy } from "lucide-react";

import { EntityAvatar } from "@/components/entity-avatar";
import { EmptyState } from "@/components/public-views";
import { SemanticBadge } from "@/components/product-ui/product-ui";
import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";
import {
  arrayValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";
import { publicWalletPerformance } from "@/lib/wallet-performance";

import styles from "./wallets.module.css";

export function WalletDirectoryClient({
  initialPage = 1,
  initialPayload,
  initialQuery = "",
}: {
  initialPage?: number;
  initialPayload: JsonObject | null;
  initialQuery?: string;
}) {
  const [draftQuery, setDraftQuery] = useState(initialQuery);
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
  const [page, setPage] = useState(initialPage);
  const [payload, setPayload] = useState<JsonObject | null>(initialPayload);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const requestRef = useRef<AbortController | null>(null);

  async function loadDirectory(
    query: string,
    nextPage: number,
    cursor = "",
    direction: "next" | "previous" = "next",
  ) {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    try {
      const requestQuery = new URLSearchParams({ page: String(nextPage), pageSize: "50" });
      if (query) requestQuery.set("q", query);
      if (cursor) {
        requestQuery.set("cursor", cursor);
        requestQuery.set("direction", direction);
      }
      const response = await fetch(`/api/wallets?${requestQuery.toString()}`, {
        signal: controller.signal,
      });
      const nextPayload = await response.json().catch(() => null) as JsonObject | null;
      if (!response.ok || !nextPayload) throw new Error("wallet search unavailable");
      setPayload(nextPayload);
      setSubmittedQuery(query);
      setPage(nextPage);
      setUnavailable(false);
      const search = new URLSearchParams();
      if (query) search.set("q", query);
      if (nextPage > 1) search.set("page", String(nextPage));
      if (cursor) {
        search.set("cursor", cursor);
        search.set("direction", direction);
      }
      window.history.replaceState(null, "", search.size ? `/wallets?${search.toString()}` : "/wallets");
    } catch (error: unknown) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setUnavailable(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = draftQuery.trim().slice(0, 120);
    setDraftQuery(clean);
    void loadDirectory(clean, 1);
  }

  const wallets = arrayValue(payload?.items);
  const profileCoverage = objectValue(payload?.profileCoverage);
  const measuredProfiles = numberValue(profileCoverage.count) ?? 0;
  const directoryScope = textValue(payload?.directoryScope, "agent_projection");
  const pfUniverseDirectory = directoryScope === "pf_wallet_universe";
  const pagination = objectValue(payload?.pagination);
  const currentPage = numberValue(pagination.page) ?? page;
  const pageSize = numberValue(pagination.pageSize) ?? 50;
  const totalItems = numberValue(pagination.totalItems);
  const totalPages = numberValue(pagination.totalPages);
  const countMode = textValue(pagination.countMode, totalItems === null ? "not_counted" : "snapshot");
  const hasPrevious = typeof pagination.hasPrevious === "boolean"
    ? pagination.hasPrevious
    : currentPage > 1;
  const hasNext = typeof pagination.hasNext === "boolean"
    ? pagination.hasNext
    : totalPages !== null && currentPage < totalPages;
  const nextCursor = textValue(pagination.nextCursor);
  const previousCursor = textValue(pagination.previousCursor);
  const rangeStart = wallets.length ? (currentPage - 1) * pageSize + 1 : 0;
  const rangeEnd = rangeStart + Math.max(0, wallets.length - 1);

  return (
    <>
      <section className={`panel public-wallet-search-panel ${styles.searchSection}`}>
        <div>
          <span>WALLET SEARCH</span>
          <strong>Address, account, label or chain</strong>
        </div>
        <form action="/wallets" method="get" onSubmit={submit} role="search">
          <MagnifyingGlassIcon aria-hidden="true" size={18} weight="light" />
          <input
            aria-label="Search wallets"
            name="q"
            minLength={2}
            onChange={(event) => setDraftQuery(event.target.value.slice(0, 120))}
            placeholder="wallet address, @account, identity label..."
            value={draftQuery}
          />
          <button disabled={loading} type="submit">{loading ? "Searching…" : "Search"}</button>
        </form>
      </section>

      <section className={`panel public-wallet-results ${styles.resultsSection}`}>
        <div className={`panel-header compact ${styles.resultsHeader}`}>
          <div>
            <h2>{submittedQuery ? "Matching wallet identities" : "Wallet intelligence directory"}</h2>
            <p>{unavailable
              ? "Search is temporarily unavailable. Showing saved results."
              : submittedQuery
                ? countMode === "exact"
                  ? `${displayNumber(totalItems)} exact wallet match in the current directory.`
                  : `${displayNumber(wallets.length)} indexed matches on this page. The database stays bounded and does not scan a full result count.`
                : pfUniverseDirectory
                  ? "Wallets with resolved identity and measured performance are shown first."
                  : "Showing saved wallet data."}</p>
          </div>
          <div className={styles.directorySummary} aria-label="Wallet directory ranking">
            <span>{pfUniverseDirectory ? "WALLET DIRECTORY" : "Wallet profiles"}</span>
            <strong>{totalItems === null
              ? `${displayNumber(wallets.length)} shown`
              : `${displayNumber(totalItems)} ${totalItems === 1 ? "wallet" : "wallets"}`} · {measuredProfiles > 0
                ? `${displayNumber(measuredProfiles)} ${measuredProfiles === 1 ? "profile" : "profiles"} with results on this page`
                : "stored profiles"}</strong>
          </div>
        </div>
        {wallets.length ? (
          <div aria-label="Ranked wallet evidence" className={styles.directory} role="table">
            <div className={styles.directoryHead} role="row">
              <span role="columnheader">Wallet identity</span>
              <span role="columnheader">Account</span>
              <span role="columnheader">Score</span>
              <span role="columnheader">PnL</span>
              <span role="columnheader">Win rate</span>
              <span aria-hidden="true" />
            </div>
            {wallets.map((wallet, index) => {
              const address = textValue(wallet.address);
              const chainRef = textValue(wallet.chainRef, "solana:mainnet");
              const chainSlug = chainRef === "solana:mainnet" ? "solana-mainnet" : chainRef.replaceAll(":", "-");
              const href = `/wallets/${encodeURIComponent(chainSlug)}/${encodeURIComponent(address)}`;
              const profile = objectValue(wallet.profile);
              const identity = objectValue(profile.identity);
              const account = objectValue(wallet.account);
              const score = objectValue(profile.score);
              const performance = publicWalletPerformance(profile.performance);
              const handle = textValue(identity.handle) || textValue(wallet.handle);
              const cleanHandle = handle.replace(/^@/, "");
              const label = textValue(identity.label) || textValue(wallet.label);
              const accountHref = textValue(account.href, textValue(wallet.accountHref, cleanHandle ? `/accounts/${cleanHandle}` : ""));
              const labels = walletLabels(identity);
              const finalScore = numberValue(score.final);
              const quality = numberValue(score.quality);
              const pnl = performance.pnl;
              const winrate = performance.winrate;
              const evidenceCount = numberValue(wallet.evidencePackCount) ?? 0;
              const isFeatured = index < 3 && (finalScore !== null || Boolean(cleanHandle));
              const interestRank = (currentPage - 1) * pageSize + index + 1;
              return (
                <article className={styles.directoryRow} data-featured={isFeatured} key={address || index} role="row">
                  <Link aria-label={`Open wallet ${address}`} className={styles.walletSurfaceLink} href={href} />
                  <span className={styles.identityCell} role="cell">
                    <span className={styles.rank} aria-label={`Interest rank ${interestRank}`}>{String(interestRank).padStart(2, "0")}</span>
                    <span className={styles.identityCopy}>
                      {label ? <span className={styles.identityTitle}><strong>{label}</strong></span> : null}
                      <span className={styles.addressLine} data-primary={!label}>
                        <code title={address}>
                          <span className={styles.fullAddress}>{address || "Unknown wallet"}</span>
                          <span className={styles.compactAddress}>{shortAddress(address) || "Unknown wallet"}</span>
                        </code>
                        {address ? <CopyWalletAddress address={address} /> : null}
                      </span>
                      <span className={styles.badges}>
                        {labels.length ? <>
                          <span className={styles.desktopLabels}>{labels.map((value) => <SemanticBadge key={value} tone={labelTone(value)}>{labelCaption(value)}</SemanticBadge>)}</span>
                          <span className={`${styles.evidenceLabel} ${styles.compactLabels}`}>{labels.map(labelCaption).join(" · ")}</span>
                        </> : null}
                        {!labels.length ? <span className={styles.evidenceLabel}>{evidenceCount > 0 ? `${displayNumber(evidenceCount)} evidence` : "Observed"}</span> : null}
                      </span>
                    </span>
                  </span>
                  <span className={styles.accountCell} role="cell">
                    {cleanHandle && accountHref ? (
                      <>
                        <EntityAvatar
                          alt={`Avatar for @${cleanHandle}`}
                          className={styles.accountAvatar}
                          imageUrl={textValue(account.imageUrl) || null}
                          label={cleanHandle.slice(0, 2).toUpperCase()}
                          seed={`account:${cleanHandle}`}
                          shape="circle"
                        />
                        <span>
                          <Link href={accountHref}>{textValue(account.displayName, `@${cleanHandle}`)}</Link>
                          <small>@{cleanHandle}</small>
                        </span>
                      </>
                    ) : (
                      <>
                        <EntityAvatar
                          alt={`Wallet identity ${address}`}
                          className={styles.accountAvatar}
                          label={address.slice(0, 2).toUpperCase() || "WA"}
                          seed={`wallet:${address}`}
                          shape="circle"
                        />
                        <span className={styles.unlinkedAccount}>
                          <strong>Unlinked</strong>
                          <small>No public X identity</small>
                        </span>
                      </>
                    )}
                  </span>
                  <span className={styles.scoreCell} data-tone={scoreTone(finalScore)} role="cell">
                    <small>PROFILE SCORE</small>
                    <strong>{finalScore === null ? "—" : Math.round(finalScore)}{finalScore === null ? "" : <em>/100</em>}</strong>
                    <span>{scoreCaption(finalScore, quality)}</span>
                  </span>
                  <span className={styles.pnlCell} data-tone={pnlTone(pnl)} role="cell">
                    <small>PNL</small>
                    <strong>{formatPnl(pnl)}</strong>
                    <span>{performance.state === "insufficient_sample"
                      ? "sample unavailable"
                      : pnl === null ? "Not measured" : "stored performance"}</span>
                  </span>
                  <span className={styles.winrateCell} data-tone={winrateTone(winrate)} role="cell">
                    <small>WIN RATE</small>
                    <strong>{winrate === null ? "—" : formatPercent(winrate)}</strong>
                    <span>{winrate === null ? "Profile building" : "measured sample"}</span>
                  </span>
                  <Link aria-label={`Open wallet ${address}`} className={styles.openWallet} href={href} title="Open wallet profile">
                    Open
                  </Link>
                </article>
              );
            })}
          </div>
        ) : <EmptyState>No matching wallets found.</EmptyState>}
        {wallets.length ? (
          <footer className={styles.paginationFooter}>
            <span>Showing {displayNumber(rangeStart)}–{displayNumber(rangeEnd)}{totalItems === null
              ? " indexed matches · exact total not scanned"
              : ` of ${displayNumber(totalItems)}${pfUniverseDirectory ? " wallets" : " stored profiles"}`}</span>
            <nav aria-label="Wallet directory pagination">
              <button disabled={loading || !hasPrevious} onClick={() => void loadDirectory(submittedQuery, Math.max(1, currentPage - 1), previousCursor, previousCursor ? "previous" : "next")} type="button">
                Previous
              </button>
              <strong>Page {currentPage}{totalPages === null ? "" : ` / ${Math.max(1, totalPages)}`}</strong>
              <button disabled={loading || !hasNext} onClick={() => void loadDirectory(submittedQuery, currentPage + 1, nextCursor, "next")} type="button">
                Next
              </button>
            </nav>
          </footer>
        ) : null}
      </section>
      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / WALLET FIELD" />
    </>
  );
}

function walletLabels(identity: JsonObject) {
  return (Array.isArray(identity.labels) ? identity.labels : [])
    .map((value) => textValue(value).trim())
    .filter(Boolean)
    .filter((value, index, values) => values.findIndex((candidate) => candidate.toLowerCase() === value.toLowerCase()) === index)
    .sort((left, right) => labelPriority(right) - labelPriority(left))
    .slice(0, 3);
}

function labelPriority(value: string) {
  const label = value.toLowerCase();
  if (label.includes("kol")) return 4;
  if (label.includes("smart")) return 3;
  if (label.includes("dev") || label.includes("creator")) return 2;
  if (label.includes("risk") || label.includes("bot")) return 1;
  return 0;
}

function labelTone(value: string): "account" | "positive" | "warning" | "negative" | "neutral" {
  const label = value.toLowerCase();
  if (label.includes("kol")) return "account";
  if (label.includes("smart")) return "positive";
  if (label.includes("dev") || label.includes("creator")) return "warning";
  if (label.includes("risk") || label.includes("bot")) return "negative";
  return "neutral";
}

function labelCaption(value: string) {
  const normalized = value.replaceAll("_", " ").replaceAll("-", " ");
  return normalized.toLowerCase() === "kol"
    ? "KOL"
    : normalized.replace(/\b\w/g, (character) => character.toUpperCase());
}

function shortAddress(value: string) {
  return value.length > 18 ? `${value.slice(0, 6)}…${value.slice(-6)}` : value;
}

function CopyWalletAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      aria-label={`Copy wallet address ${address}`}
      className={styles.copyWallet}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1_500);
        } catch {
          setCopied(false);
        }
      }}
      title={copied ? "Copied" : "Copy wallet address"}
      type="button"
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

function displayNumber(value: unknown) {
  const parsed = numberValue(value);
  return new Intl.NumberFormat("en-US").format(parsed ?? 0);
}

function formatPnl(value: number | null) {
  if (value === null) return "—";
  const percent = value * 100;
  return `${percent > 0 ? "+" : ""}${percent.toFixed(Math.abs(percent) >= 100 ? 0 : 1)}%`;
}

function formatPercent(value: number) {
  const percent = value <= 1 ? value * 100 : value;
  return `${percent.toFixed(percent >= 10 ? 0 : 1)}%`;
}

function scoreTone(value: number | null) {
  if (value === null) return "neutral";
  if (value >= 70) return "positive";
  if (value >= 45) return "warning";
  return "negative";
}

function scoreCaption(value: number | null, quality: number | null) {
  if (value === null) return quality === null ? "Profile building" : `Quality ${Math.round(quality)}`;
  if (value >= 70) return "Strong profile";
  if (value >= 45) return "Review profile";
  return "Low confidence";
}

function pnlTone(value: number | null) {
  if (value === null || value === 0) return "neutral";
  return value > 0 ? "positive" : "negative";
}

function winrateTone(value: number | null) {
  if (value === null) return "neutral";
  const ratio = value > 1 ? value / 100 : value;
  if (ratio >= .6) return "positive";
  if (ratio >= .45) return "warning";
  return "negative";
}
