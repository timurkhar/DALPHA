"use client";

import { CheckIcon, CopyIcon, CurrencyCircleDollarIcon, FactoryIcon, PulseIcon, SwapIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { parseRobinhoodTokenBoard, type RobinhoodTokenBoard } from "@/lib/robinhood-market-contract";

import styles from "./token-board.module.css";

type Delivery = "connecting" | "live" | "delayed" | "stale" | "reconnecting";
const POLLING_FALLBACK_MS = 10_000;

export function RobinhoodTokenBoardLive({ initial }: { initial: RobinhoodTokenBoard | null }) {
  const [board, setBoard] = useState<RobinhoodTokenBoard | null>(initial);
  const current = useRef<RobinhoodTokenBoard | null>(initial);
  const [connection, setConnection] = useState<Delivery>(initial?.freshness === "live" ? "live" : initial ? "delayed" : "connecting");
  const [lastAt, setLastAt] = useState(initial ? Date.parse(initial.measuredAt) : 0);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;
    let pollTimer: number | null = null;
    const accept = (candidate: unknown) => {
      const parsed = parseRobinhoodTokenBoard(candidate);
      if (!parsed || Number(parsed.producerSequence) < Number(current.current?.producerSequence ?? 0)) return;
      current.current = parsed;
      setBoard(parsed);
      setLastAt(Date.parse(parsed.measuredAt));
      setConnection(parsed.freshness === "live" ? "live" : "delayed");
    };
    const snapshot = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/live/chains/robinhood/token-board", { cache: "no-store" });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !parseRobinhoodTokenBoard(payload)) throw new Error("invalid Robinhood board");
        accept(payload);
      } catch {
        if (!cancelled) setConnection((value) => value === "live" ? "delayed" : "reconnecting");
      }
    };
    const onSnapshot = (message: MessageEvent<string>) => {
      try {
        const event = JSON.parse(message.data) as { board?: unknown };
        accept(event.board);
      } catch {
        // Keep the last validated board.
      }
    };
    const connect = () => {
      if (cancelled || document.visibilityState !== "visible" || source) return;
      source = new EventSource("/api/live/chains/robinhood/token-board/stream");
      source.addEventListener("snapshot", onSnapshot as EventListener);
      source.onopen = () => setConnection((value) => value === "stale" ? "reconnecting" : value);
      source.onerror = () => {
        source?.close();
        source = null;
        setConnection("reconnecting");
        if (pollTimer === null) {
          void snapshot();
          pollTimer = window.setInterval(() => void snapshot(), POLLING_FALLBACK_MS);
        }
      };
    };
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        source?.close();
        source = null;
        if (pollTimer !== null) window.clearInterval(pollTimer);
        pollTimer = null;
      } else {
        void snapshot();
        connect();
      }
    };
    document.addEventListener("visibilitychange", visibility);
    void snapshot();
    connect();
    return () => {
      cancelled = true;
      source?.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  const eventAge = lastAt ? Math.max(0, clock - lastAt) : Number.POSITIVE_INFINITY;
  const delivery: Delivery = connection === "reconnecting" ? connection : eventAge <= 5_000 ? "live" : eventAge <= 30_000 ? "delayed" : board ? "stale" : connection;
  const rows = useMemo(
    () => [...(board?.rows ?? [])].sort((a, b) => Number(b.volume_quote_24h) - Number(a.volume_quote_24h)),
    [board],
  );
  const launchpads = new Set(rows.map((row) => row.launcher_id).filter(Boolean)).size;
  const quotes = new Set(rows.map((row) => row.quote_address).filter(Boolean)).size;
  const trades = rows.reduce((sum, row) => sum + Number(row.trades_24h), 0);

  return (
    <div className={styles.surface}>
      <header className={styles.hero}>
        <div className={styles.heroIdentity}>
          <span className={styles.eyebrow}><PulseIcon size={14} weight="duotone" /> EVM MARKET VIEW</span>
          <h1>Token Board</h1>
        </div>
        <p className={styles.heroBrief}>Robinhood Chain activity by exact ERC-20 address, launchpad and explicit quote market. Solana holder and farm fields are intentionally not reused.</p>
        <div className={styles.heroRuntime} aria-label="Robinhood Chain update status">
          <span className={styles.chainRuntimeMark} data-delivery={delivery}>4663</span>
          <div className={styles.liveReadout}>
            <span data-delivery={delivery}>{delivery.toUpperCase()}</span>
            <strong>{board ? "Stored Chainstack projection" : "Connecting"}</strong>
            <small>{board ? `sequence ${board.producerSequence} · ${ageLabel(eventAge)}` : "No provider call is made by this page"}</small>
          </div>
        </div>
      </header>

      <section className={styles.metrics} aria-label="Robinhood Token Board summary">
        <Metric icon={<SwapIcon size={17} />} label="Active tokens" value={board ? rows.length : null} note="exact ERC-20 rows" />
        <Metric icon={<FactoryIcon size={17} />} label="Launchpads" value={board ? launchpads : null} note="attributed sources" />
        <Metric icon={<CurrencyCircleDollarIcon size={17} />} label="Quote markets" value={board ? quotes : null} note="never merged as USD" />
        <Metric icon={<PulseIcon size={17} />} label="Trades · 24h" value={board ? trades : null} note="canonical executions" />
      </section>

      <section className={styles.board}>
        <header className={styles.boardHeader}>
          <div><span>Robinhood Chain · eip155:4663</span><h2>Launch and venue activity</h2></div>
          <nav aria-label="Robinhood market views"><Link href="/token-board">Token Board</Link></nav>
        </header>
        {rows.length ? (
          <div className={`${styles.tableWrap} ${styles.robinhoodTable}`}>
            <div className={`${styles.row} ${styles.robinhoodRow} ${styles.columnLabels}`} aria-hidden="true">
              <span>#</span><span>Token · exact address</span><span>Launchpad</span><span>Price · quote</span><span>Volume · 24h</span><span>Trades · 24h</span><span>Last execution</span>
            </div>
            {rows.map((row, index) => <RobinhoodRow index={index + 1} key={row.address} row={row} />)}
          </div>
        ) : (
          <div className={styles.empty}><span className={styles.emptyIcon}><PulseIcon size={21} /></span><div><strong>{board ? "No tracked Robinhood markets yet" : "Connecting to stored Robinhood evidence"}</strong><p>The board becomes available after the isolated producer and Agent shadow adapter pass their canary. Solana remains unaffected.</p></div></div>
        )}
      </section>
    </div>
  );
}

function RobinhoodRow({ index, row }: { index: number; row: RobinhoodTokenBoard["rows"][number] }) {
  const [copied, setCopied] = useState(false);
  return (
    <article className={`${styles.row} ${styles.robinhoodRow}`}>
      <span className={styles.position}>{index}</span>
      <span className={styles.tokenCell}>
        <Link className={styles.evmToken} href={`/chains/robinhood/tokens/${row.address}`}>
          <strong>{row.symbol ? `$${row.symbol}` : short(row.address)}</strong><small>{row.name ?? "ERC-20 token"}</small>
        </Link>
        <button className={styles.addressButton} onClick={async () => {
          try { await navigator.clipboard.writeText(row.address); setCopied(true); window.setTimeout(() => setCopied(false), 1_500); } catch { setCopied(false); }
        }} type="button">{copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}<code>{copied ? "copied" : short(row.address)}</code></button>
      </span>
      <span className={styles.metricCell}><strong>{row.launcher_id ?? "—"}</strong><small>attribution</small></span>
      <span className={styles.metricCell}><strong>{formatDecimal(row.price_quote)}</strong><small>{short(row.quote_address)}</small></span>
      <span className={styles.metricCell}><strong>{formatDecimal(row.volume_quote_24h)}</strong><small>{short(row.quote_address)}</small></span>
      <span className={styles.metricCell}><strong>{formatInteger(Number(row.trades_24h))}</strong><small>executions</small></span>
      <span className={styles.metricCell}><strong>{row.last_trade_at ? ageLabel(Date.now() - Date.parse(row.last_trade_at)) : "—"}</strong><small>{row.last_trade_at ? new Date(row.last_trade_at).toLocaleTimeString() : "not observed"}</small></span>
    </article>
  );
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: number | null; note: string }) {
  return <div>{icon}<span>{label}<small>{note}</small></span><strong>{value === null ? "—" : formatInteger(value)}</strong></div>;
}
function short(value: string | null) { return value ? `${value.slice(0, 6)}…${value.slice(-4)}` : "not set"; }
function formatInteger(value: number) { return Number.isFinite(value) ? Intl.NumberFormat("en", { notation: value >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value) : "—"; }
function formatDecimal(value: string | null) { const number = Number(value); return Number.isFinite(number) ? Intl.NumberFormat("en", { notation: Math.abs(number) >= 10_000 ? "compact" : "standard", maximumSignificantDigits: 6 }).format(number) : "—"; }
function ageLabel(ms: number) { if (!Number.isFinite(ms)) return "waiting"; const seconds = Math.max(0, Math.floor(ms / 1_000)); return seconds < 60 ? `${seconds}s ago` : seconds < 3_600 ? `${Math.floor(seconds / 60)}m ago` : `${Math.floor(seconds / 3_600)}h ago`; }
