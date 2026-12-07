"use client";

import {
  CheckIcon,
  CopyIcon,
  FunnelXIcon,
  GaugeIcon,
  GlobeSimpleIcon,
  ShieldCheckIcon,
  SwordIcon,
  UsersThreeIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { Boxes } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { EntityAvatar } from "@/components/entity-avatar";
import {
  ProviderMark,
  SemanticBadge,
} from "@/components/product-ui/product-ui";
import {
  applyTokenBoardEvent,
  parseTokenBoardEvent,
  type PublicTokenBoardRow,
  type PublicTokenBoardView,
} from "@/lib/token-board-contract";

import styles from "./token-board.module.css";

type LiveTokenBoardRow = PublicTokenBoardRow;
type DeliveryState = "connecting" | "live" | "delayed" | "stale" | "reconnecting";
const POLLING_FALLBACK_MS = 10_000;

export function TokenBoardLive({ embedded = false }: { embedded?: boolean }) {
  const [board, setBoard] = useState<PublicTokenBoardView | null>(null);
  const boardRef = useRef<PublicTokenBoardView | null>(null);
  const [connection, setConnection] = useState<DeliveryState>("connecting");
  const [lastEventAt, setLastEventAt] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [hideObviousFarm, setHideObviousFarm] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;
    let pollTimer: number | null = null;

    const readSnapshot = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/live/token-board", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as PublicTokenBoardView | null;
        if (
          !response.ok
          || payload?.contract !== "public_token_board_view_v2"
          || payload.schemaVersion !== 2
        ) {
          throw new Error("invalid token board view");
        }
        if (cancelled) return;
        if (boardRef.current && payload.sequence < boardRef.current.sequence) return;
        boardRef.current = payload;
        setBoard(payload);
        setLastEventAt(validEpochMs(payload.generatedAt));
      } catch {
        if (cancelled) return;
        setConnection((current) => current === "live" ? "delayed" : "reconnecting");
      }
    };

    const acceptEvent = (message: MessageEvent<string>) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(message.data);
      } catch {
        return;
      }
      const event = parseTokenBoardEvent(parsed);
      if (!event || event.kind === "heartbeat") return;
      if (boardRef.current && event.sequence < boardRef.current.sequence) return;
      const generatedAt = event.kind === "snapshot"
        ? event.board.generatedAt
        : event.meta.generatedAt;
      const next = applyTokenBoardEvent(boardRef.current, event);
      if (!next) {
        setConnection("reconnecting");
        void readSnapshot();
        return;
      }
      boardRef.current = next;
      setBoard(next);
      setLastEventAt(validEpochMs(generatedAt));
      setConnection("live");
    };

    const connect = () => {
      if (cancelled || document.visibilityState !== "visible" || source) return;
      setConnection((current) => current === "stale" ? "reconnecting" : "connecting");
      source = new EventSource("/api/live/token-board/stream");
      source.addEventListener("snapshot", acceptEvent as EventListener);
      source.addEventListener("delta", acceptEvent as EventListener);
      source.onopen = () => setConnection((current) => current === "stale" ? "reconnecting" : current);
      source.onerror = () => {
        source?.close();
        source = null;
        setConnection("reconnecting");
        if (pollTimer === null) {
          void readSnapshot();
          pollTimer = window.setInterval(() => void readSnapshot(), POLLING_FALLBACK_MS);
        }
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        source?.close();
        source = null;
        if (pollTimer !== null) window.clearInterval(pollTimer);
        pollTimer = null;
        return;
      }
      void readSnapshot();
      connect();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    void readSnapshot();
    connect();
    return () => {
      cancelled = true;
      source?.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      setHideObviousFarm(window.localStorage.getItem("dalpha.token-board.hide-obvious-farm") === "1");
    } catch {
      // Local persistence is optional.
    }
  }, []);

  const eventAgeMs = lastEventAt ? Math.max(0, clock - lastEventAt) : Number.POSITIVE_INFINITY;
  const delivery: DeliveryState = connection === "reconnecting"
    ? "reconnecting"
    : eventAgeMs <= 2_000
    ? "live"
    : eventAgeMs <= 5_000
    ? "delayed"
    : board
    ? "stale"
    : connection;
  const rows = board?.rows ?? [];
  const ranked = rows.filter((row) => row.systemRank !== null).length;
  const holderCovered = rows.filter((row) => row.holderCount !== null).length;
  const pvpCovered = rows.filter((row) => row.pvpState && row.pvpState !== "unknown").length;
  const hiddenFarmCount = rows.filter(isObviousFarm).length;
  const visibleRows = useMemo(
    () => hideObviousFarm ? rows.filter((row) => !isObviousFarm(row)) : rows,
    [hideObviousFarm, rows],
  );
  const status = boardStatus(board, delivery);

  return (
    <div className={embedded ? styles.surface : `page-content ${styles.page}`}>
        <header className={styles.hero}>
          <div className={styles.heroIdentity}>
            <span className={styles.eyebrow}><Boxes size={14} /> ON-CHAIN MARKET VIEW</span>
            <h1>Token Board</h1>
          </div>
          <p className={styles.heroBrief}>
            Compare active tokens by rank, holder health, farm risk and short-window flow.
            Open any row for its full evidence trail.
          </p>
          <div className={styles.heroRuntime} aria-label="Token Board update status">
            <MarketPulse delivery={delivery} />
            <div className={styles.liveReadout}>
              <span data-delivery={delivery}>{status.label}</span>
              <strong>{status.title}</strong>
              <small>{status.detail}</small>
            </div>
          </div>
        </header>

        <section className={styles.metrics} aria-label="Token Board summary">
          <Metric icon={<GaugeIcon size={17} weight="duotone" />} label="Active tokens" value={board ? rows.length : null} note="in the current market window" />
          <Metric icon={<ShieldCheckIcon size={17} weight="duotone" />} label="Ranked now" value={board ? ranked : null} note="with a current DALPHA rank" />
          <Metric icon={<UsersThreeIcon size={17} weight="duotone" />} label="Holder profiles" value={board ? holderCovered : null} note="ready to compare" />
          <Metric icon={<SwordIcon size={17} weight="duotone" />} label="PVP groups" value={board ? pvpCovered : null} note="identity competition detected" />
        </section>

        <section className={styles.board}>
          <header className={styles.boardHeader}>
            <div>
              <span>Market window</span>
              <h2>Ranked token flow</h2>
            </div>
            <div className={styles.boardActions}>
              {rows.length && hiddenFarmCount ? <button
                aria-pressed={hideObviousFarm}
                className={hideObviousFarm ? styles.filterActive : undefined}
                onClick={() => {
                  const next = !hideObviousFarm;
                  setHideObviousFarm(next);
                  try {
                    window.localStorage.setItem("dalpha.token-board.hide-obvious-farm", next ? "1" : "0");
                  } catch {
                    // Local persistence is optional.
                  }
                }}
                title="Hide only backend-quarantined rows with corroborated high farmer risk."
                type="button"
              >
                <FunnelXIcon size={14} />
                {hideObviousFarm ? `Farm hidden · ${hiddenFarmCount}` : `Hide obvious farm · ${hiddenFarmCount}`}
              </button> : null}
              <nav aria-label="Related intelligence">
                <Link href="/hot-motion">Hot Motion</Link>
                <Link href="/feed">Feed</Link>
              </nav>
            </div>
          </header>

          {visibleRows.length ? (
            <div className={styles.tableWrap}>
              <div className={`${styles.row} ${styles.columnLabels}`} aria-hidden="true">
                <span>#</span><span>Token · contract · motion</span><span>Rank</span><span>Holder health</span><span>Holders</span><span>Farm</span><span>PVP</span><span>Flow · 15s</span><span>Market cap</span><span>Buy · 15s</span><span>Path · 48s</span>
              </div>
              {visibleRows.map((row) => <TokenRow clock={clock} key={row.mint} row={row} />)}
            </div>
          ) : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}><WarningCircleIcon size={21} weight="duotone" /></span>
              <div>
                <strong>{board && hiddenFarmCount ? "All active tokens are hidden by the farm filter" : board ? "No active token rows yet" : "Connecting to the market window"}</strong>
                <p>{board
                  ? hiddenFarmCount
                    ? "Show filtered rows to review the full current market window."
                    : "Token tracking is temporarily quiet. Hot Motion and Signal Feed remain available while on-chain coverage resumes."
                  : "The board will populate automatically when the current market window is available."}</p>
                {!board || hiddenFarmCount ? null : (
                  <nav aria-label="Explore available intelligence">
                    <Link href="/hot-motion">See tokens gaining attention</Link>
                    <Link href="/feed">Open Signal Feed</Link>
                  </nav>
                )}
              </div>
            </div>
          )}
        </section>
    </div>
  );
}

function TokenRow({ clock, row }: { clock: number; row: LiveTokenBoardRow }) {
  const pvpTone = row.pvpGroupTone === null ? undefined : `tone${Math.abs(Math.round(row.pvpGroupTone)) % 6}`;
  const motion = motionReading(row);
  const [copied, setCopied] = useState(false);
  return (
    <article
      className={`${styles.row} ${pvpTone ? styles[pvpTone] : ""}`}
      data-avatar={row.imageUrl ? "provider" : "fallback"}
      data-pvp={row.pvpState === "pvp_arena" ? "arena" : "none"}
    >
      <span className={styles.position}>{row.rank ?? "—"}</span>
      <span className={styles.tokenCell}>
        <div className={styles.tokenPrimary}>
          <Link className={styles.token} href={`/tokens/${encodeURIComponent(row.mint)}`}>
            <span className={styles.avatarFrame}>
              <EntityAvatar className={styles.avatar} imageUrl={row.imageUrl} label={initials(row.symbol)} seed={row.mint} />
              <span className={styles.avatarMagnifier} aria-hidden="true">
                <EntityAvatar className={styles.avatarPreview} imageUrl={row.imageUrl} label={initials(row.symbol)} seed={row.mint} />
              </span>
            </span>
            <span>
              <strong>${row.symbol}</strong>
              <small>{row.name}</small>
              {!row.imageUrl ? <em>metadata image pending</em> : null}
            </span>
          </Link>
          <span className={styles.motionSignal} data-motion={motion.tone} title={motion.title}>
            <i aria-hidden="true" />
            <span><b>{motion.label}</b><small>{motion.detail}</small></span>
          </span>
        </div>
        <div className={styles.identityActions}>
          <button
            aria-label={`Copy ${row.symbol} contract`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(row.mint);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1_500);
              } catch {
                setCopied(false);
              }
            }}
            title={row.mint}
            type="button"
          >
            {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
            <code>{copied ? "copied" : shortMint(row.mint)}</code>
          </button>
          <TokenSourceLinks row={row} />
        </div>
      </span>
      <span className={`${styles.rankCell} ${rankAccentClass(row)}`}>
        <strong>{row.systemRank === null ? "—" : Math.round(row.systemRank)}</strong>
        <small>{row.rankStatus || "unmeasured"}</small>
      </span>
      <span className={`${styles.metricCell} ${styles.holderHealthCell} ${riskClass(row)}`} tabIndex={0}>
        <strong>{row.holderScore === null ? "—" : `${formatScore(row.holderScore)}/100`}</strong>
        <small>{holderHealthLabel(row)}</small>
        <HolderEvidence row={row} />
      </span>
      <span className={styles.metricCell}>
        <strong>{row.holderCount === null ? "—" : formatInteger(row.holderCount)}</strong>
        <small>{row.tradingHolderCount == null ? "trading pending" : `${formatInteger(row.tradingHolderCount)} trading`}</small>
      </span>
      <span
        className={`${styles.farmCell} ${farmAccentClass(row.farmState)}`}
        title="Backend pf-volume antifarm result from the same atomic revision as holder score and System Rank."
      >
        <strong>{row.farmerRiskScore === null ? "—" : Math.round(row.farmerRiskScore)}</strong>
        <small>{farmLabel(row.farmState)}</small>
      </span>
      <PvpCell row={row} />
      <span className={styles.metricCell}>
        <strong>{formatSol(row.volume15sSol)}</strong>
        <small>{row.trades15s === null ? "tx pending" : `${formatInteger(row.trades15s)} tx`}</small>
      </span>
      <span className={styles.metricCell}>
        <strong>{formatMarketCap(row.marketCapUsd, row.marketCapSol)}</strong>
        <small>
          {row.originAt !== null ? (
            <time dateTime={new Date(row.originAt).toISOString()} title={originTitle(row)}>
              {formatAge(Math.max(0, (clock - row.originAt) / 1_000))}
            </time>
          ) : row.ageSec === null ? "age pending" : formatAge(row.ageSec)}
        </small>
      </span>
      <span className={`${styles.metricCell} ${toneClass(row.buyPercent === null ? null : row.buyPercent - 50)}`}>
        <strong>{row.buyPercent === null ? "—" : formatPercent(row.buyPercent)}</strong>
        <small>{formatSigned(row.growth)}</small>
      </span>
      <span className={styles.sparkCell}><Sparkline values={row.series} /></span>
    </article>
  );
}

function MarketPulse({ delivery }: { delivery: DeliveryState }) {
  return (
    <svg
      aria-label={`Market delivery ${delivery}`}
      className={styles.marketPulse}
      data-delivery={delivery}
      role="img"
      viewBox="0 0 92 52"
    >
      <path className={styles.pulseRail} d="M4 35H20L27 28L35 41L44 13L52 31L60 25L68 35H88" />
      <path className={styles.pulseTrace} d="M4 35H20L27 28L35 41L44 13L52 31L60 25L68 35H88" pathLength="1" />
      <line className={styles.pulseBid} x1="7" x2="22" y1="17" y2="17" />
      <line className={styles.pulseAsk} x1="70" x2="85" y1="45" y2="45" />
    </svg>
  );
}

function HolderEvidence({ row }: { row: LiveTokenBoardRow }) {
  return (
    <span className={styles.evidencePopover} role="tooltip">
      <strong>PF Volume holder evidence</strong>
      <span><small>Health</small><b>{row.holderScore == null ? "Pending" : `${formatScore(row.holderScore)}/100`}</b></span>
      <span><small>Top 10</small><b>{row.top10Percent == null ? "Pending" : formatPercent(row.top10Percent)}</b></span>
      <span><small>Quality checked</small><b>{row.holderQualityCoverage == null ? "Pending" : formatInteger(row.holderQualityCoverage)}</b></span>
      <span><small>Quality weighted</small><b>{row.holderQualityWeighted == null ? "Pending" : formatScore(row.holderQualityWeighted)}</b></span>
      <span><small>Smart / dev</small><b>{`${row.smartWallets ?? "—"} / ${row.devWallets ?? "—"}`}</b></span>
      <span><small>Source</small><b>{row.holderSource || "not published"}</b></span>
    </span>
  );
}

function PvpCell({ row }: { row: LiveTokenBoardRow }) {
  const contested = row.pvpState === "pvp_arena";
  const groupSize = Math.max(2, row.pvpGroupSize ?? 2);
  if (row.pvpState === "solo_fresh") {
    return <span className={styles.pvpCell}><span className={styles.pvpSolo}>solo</span><small>no active peers</small></span>;
  }
  return (
    <span className={styles.pvpCell} tabIndex={0}>
      <SemanticBadge tone={pvpSemanticTone(row.pvpState)}>{pvpLabel(row)}</SemanticBadge>
      <small>{contested ? `${groupSize} exact peers` : pvpExplanation(row.pvpState)}</small>
      {contested ? (
        <span className={styles.pvpPopover} role="tooltip">
          <strong>Active PVP group</strong>
          <span className={styles.peerStack} aria-hidden="true">
            {Array.from({ length: Math.min(5, groupSize) }, (_, index) => <i key={index} />)}
            {groupSize > 5 ? <b>+{groupSize - 5}</b> : null}
          </span>
          <p>This exact token shares an active identity/ticker group with {groupSize - 1} other token{groupSize - 1 === 1 ? "" : "s"}.</p>
          <small>Shared color marks the group only; it is not a quality score.</small>
        </span>
      ) : null}
    </span>
  );
}

function TokenSourceLinks({ row }: { row: LiveTokenBoardRow }) {
  const isXPost = Boolean(row.xUrl && /\/status\/\d+/i.test(row.xUrl));
  if (!row.websiteUrl && !row.xUrl && !row.telegramUrl) {
    return <span className={styles.sourcesPending}>social pending</span>;
  }
  return (
    <nav className={styles.sourceLinks} aria-label={`Sources for ${row.symbol}`}>
      {row.websiteUrl ? (
        <a aria-label={`${row.symbol} project website`} href={row.websiteUrl} rel="noreferrer" target="_blank" title="Project website">
          <GlobeSimpleIcon aria-hidden="true" size={13} weight="regular" />
          <span>Web</span>
        </a>
      ) : null}
      {row.xUrl ? (
        <a aria-label={`${row.symbol} ${isXPost ? "X post" : "X account"}`} href={row.xUrl} rel="noreferrer" target="_blank" title={isXPost ? "X post" : "X account"}>
          <ProviderMark provider="x" />
          <span>X</span>
        </a>
      ) : null}
      {row.telegramUrl ? (
        <a aria-label={`${row.symbol} Telegram`} href={row.telegramUrl} rel="noreferrer" target="_blank" title="Telegram">
          <ProviderMark provider="telegram" />
          <span>TG</span>
        </a>
      ) : null}
    </nav>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className={styles.sparkEmpty}>—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 0.000001);
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${32 - ((value - min) / span) * 28}`).join(" ");
  const positive = values[values.length - 1] >= values[0];
  return (
    <svg aria-label={positive ? "rising recent path" : "falling recent path"} preserveAspectRatio="none" role="img" viewBox="0 0 100 36">
      <line x1="0" x2="100" y1="32" y2="32" />
      <polyline className={positive ? styles.sparkPositive : styles.sparkNegative} points={points} />
    </svg>
  );
}

function Metric({ icon, label, note, value }: { icon: React.ReactNode; label: string; note: string; value: number | null }) {
  return <div>{icon}<span>{label}<small>{note}</small></span><strong>{value === null ? "—" : formatInteger(value)}</strong></div>;
}

function pvpLabel(row: LiveTokenBoardRow): string {
  if (row.pvpState === "pvp_arena") return `PVP ×${Math.max(2, row.pvpGroupSize ?? 2)}`;
  if (row.pvpState === "solo_fresh") return "solo";
  if (row.pvpState === "reused_identity") return "reused";
  if (row.pvpState === "generic_noise") return "generic";
  return "pending";
}

function pvpSemanticTone(state: string | null): "neutral" | "positive" | "warning" | "negative" {
  if (state === "pvp_arena") return "warning";
  if (state === "reused_identity") return "negative";
  return "neutral";
}

function pvpExplanation(state: string | null): string {
  if (state === "reused_identity") return "identity reused";
  if (state === "generic_noise") return "generic pattern";
  return "identity pending";
}

function formatSol(value: number | null): string {
  if (value === null) return "—";
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K SOL`;
  if (Math.abs(value) >= 100) return `${value.toFixed(0)} SOL`;
  return `${value.toFixed(value >= 10 ? 1 : 2)} SOL`;
}

function formatMarketCap(usd: number | null, sol: number | null): string {
  if (usd === null) return formatSol(sol);
  const absolute = Math.abs(usd);
  if (absolute >= 1_000_000_000) return `$${compactNumber(usd / 1_000_000_000)}B`;
  if (absolute >= 1_000_000) return `$${compactNumber(usd / 1_000_000)}M`;
  if (absolute >= 1_000) return `$${compactNumber(usd / 1_000)}K`;
  return `$${Math.round(usd).toLocaleString("en-US")}`;
}

function compactNumber(value: number): string {
  const decimals = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2;
  return value.toFixed(decimals).replace(/\.0+$|(\.\d*[1-9])0+$/, "$1");
}

function formatInteger(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function formatScore(value: number): string {
  return value.toFixed(Math.abs(value % 1) > 0.05 ? 1 : 0);
}

function formatPercent(value: number): string {
  return `${value.toFixed(value >= 10 ? 0 : 1)}%`;
}

function formatSigned(value: number | null): string {
  if (value === null) return "growth pending";
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}% growth`;
}

function formatAge(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))}s old`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)}m old`;
  return `${Math.round(seconds / 3_600)}h old`;
}

function originTitle(row: LiveTokenBoardRow): string {
  if (row.originAt === null) return "Token origin unavailable";
  const label = row.originSource === "create_event"
    ? "Create event"
    : "First on-chain observation";
  return `${label}: ${new Date(row.originAt).toLocaleString("en-GB", {
    timeZone: "UTC",
    hour12: false,
  })} UTC`;
}

function shortMint(value: string): string {
  return value.length > 12 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value;
}

function initials(value: string): string {
  return value.replace(/^\$/, "").slice(0, 2).toUpperCase() || "TK";
}

function toneClass(value: number | null): string {
  if (value === null || Math.abs(value) < 0.01) return "";
  return value > 0 ? styles.positive : styles.negative;
}

function riskClass(row: LiveTokenBoardRow): string {
  if ((row.farmerRiskScore ?? 0) >= 60 || row.holderRiskLevel === "critical" || row.holderRiskLevel === "high") {
    return styles.negative;
  }
  if (row.holderRiskLevel === "low") return styles.positive;
  return "";
}

function holderHealthLabel(row: LiveTokenBoardRow): string {
  if (row.holderScore === null) return "not measured";
  if (row.top10Percent !== null) return `top10 ${formatPercent(row.top10Percent)}`;
  return row.holderHealthStatus?.replaceAll("_", " ") || row.holderRiskLevel || "measured";
}

function isObviousFarm(row: LiveTokenBoardRow): boolean {
  const state = row.farmState?.toLowerCase() ?? "";
  if (state === "obvious_farm" || state === "hard_skip") return true;
  return state === "quarantine" && (row.farmerRiskScore ?? 0) >= 80;
}

function rankAccentClass(row: LiveTokenBoardRow): string {
  if (row.systemRank === null) return styles.rankUnknown;
  if (row.rankStatus === "quarantine" || row.systemRank < 15) return styles.rankNegative;
  if (row.rankStatus === "confirmed" && row.systemRank >= 40) return styles.rankPositive;
  return styles.rankWarning;
}

function farmAccentClass(state: string | null): string {
  const normalized = state?.toLowerCase() ?? "";
  if (normalized === "organic_candidate" || normalized === "organic") return styles.farmOrganic;
  if (normalized === "clean") return styles.farmClean;
  if (normalized === "risk" || normalized === "suspicious") return styles.farmRisk;
  if (normalized === "obvious_farm" || normalized === "hard_skip" || normalized === "quarantine") return styles.farmObvious;
  return styles.farmUnknown;
}

function farmLabel(state: string | null): string {
  if (!state) return "UNKNOWN";
  return state.replaceAll("_", " ").toUpperCase();
}

function boardStatus(board: PublicTokenBoardView | null, state: DeliveryState): {
  label: string;
  title: string;
  detail: string;
} {
  if (!board) {
    return {
      label: state === "reconnecting" ? "RECONNECTING" : "CONNECTING",
      title: "Opening the market window",
      detail: "Active tokens will appear automatically.",
    };
  }
  if (!board.rows.length) {
    return {
      label: "STANDBY",
      title: "Waiting for market data",
      detail: "No active tokens are being tracked right now.",
    };
  }
  if (state === "reconnecting" || state === "stale") {
    return {
      label: "RECONNECTING",
      title: "Restoring live updates",
      detail: "The last market window remains visible.",
    };
  }
  return {
    label: state === "delayed" ? "CATCHING UP" : "UPDATING LIVE",
    title: `${board.rows.length.toLocaleString("en-US")} active token${board.rows.length === 1 ? "" : "s"}`,
    detail: "Rank, holders, PVP and flow refresh together.",
  };
}

function validEpochMs(value: number): number {
  const now = Date.now();
  return Number.isFinite(value) && value > 0 && value <= now + 5_000 ? value : now;
}

function motionReading(row: LiveTokenBoardRow): {
  label: string;
  detail: string;
  tone: "idle" | "new" | "hot" | "burst" | "extreme";
  title: string;
} {
  const recent = row.series.slice(-5);
  const current = Math.max(0, row.volume3sSol ?? recent[recent.length - 1] ?? 0);
  const previous = recent.slice(0, -1);
  const baseline = previous.length
    ? previous.reduce((total, value) => total + Math.max(0, value), 0) / previous.length
    : 0;
  const ratio = baseline > 0 ? current / baseline : current > 0 ? Number.POSITIVE_INFINITY : 0;
  const detail = current > 0 ? `${formatCompactSol(current)} · 3s` : "quiet";
  const title = [
    `Motion ${formatMotionRatio(ratio, current)}`,
    `current ${current.toFixed(2)} SOL / 3s`,
    baseline > 0 ? `previous 12s average ${baseline.toFixed(2)} SOL / 3s` : "previous 12s baseline empty",
    "PF motion window: current 3s volume divided by the average previous 12s",
  ].join(" · ");

  if (current <= 0) return { label: "—", detail, tone: "idle", title };
  if (!Number.isFinite(ratio)) return { label: "NEW", detail, tone: "new", title };
  if (ratio < 1.5 && current < 20) return { label: "—", detail, tone: "idle", title };
  if (current >= 100 || ratio >= 12) return { label: ratio >= 100 ? "×99" : `×${ratio.toFixed(0)}`, detail, tone: "extreme", title };
  if (current >= 30 || ratio >= 5) return { label: `×${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}`, detail, tone: "burst", title };
  return { label: `×${ratio.toFixed(1)}`, detail, tone: "hot", title };
}

function formatMotionRatio(ratio: number, current: number): string {
  if (current <= 0) return "idle";
  if (!Number.isFinite(ratio)) return "NEW";
  if (ratio >= 100) return "×99";
  return `×${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}`;
}

function formatCompactSol(value: number): string {
  if (value >= 100) return `${value.toFixed(0)} SOL`;
  if (value >= 10) return `${value.toFixed(1)} SOL`;
  return `${value.toFixed(2)} SOL`;
}
