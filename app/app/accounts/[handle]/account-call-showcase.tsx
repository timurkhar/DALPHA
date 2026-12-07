"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";

import { CopyTokenAddress } from "@/components/copy-token-address";
import { ActionLink } from "@/components/product-ui/product-ui";
import type { MeasuredSignal } from "@/lib/measured-signals";
import { providerForExternalUrl } from "@/lib/provider-destinations";

import styles from "./account-call-showcase.module.css";

export function AccountCallShowcase({ signals }: { signals: MeasuredSignal[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchOrigin = useRef<{ x: number; y: number } | null>(null);
  const safeIndex = Math.min(activeIndex, Math.max(0, signals.length - 1));
  const signal = signals[safeIndex];
  const plotId = useId().replaceAll(":", "");
  const checkpoints = useMemo(() => signal ? outcomeCheckpoints(signal) : null, [signal]);

  if (!signal || !checkpoints) return null;

  const ticker = signal.asset.ticker ? `$${signal.asset.ticker}` : signal.asset.name || "Measured token";
  const tokenHref = `/tokens/${encodeURIComponent(signal.asset.mint)}`;
  const change = percentFromMultiple(signal.outcome.currentMultiple);
  const peakChange = percentFromMultiple(signal.outcome.peakMultiple);
  const hasQualifiedPeak = (signal.marketStatus === "measured"
    || (!signal.marketStatus && signal.status === "evaluated"))
    && signal.outcome.peakMultiple !== null;
  const retraced = hasQualifiedPeak
    && signal.outcome.currentMultiple !== null
    && signal.outcome.currentMultiple < (signal.outcome.peakMultiple ?? 1) - .005;

  const move = (direction: number) => {
    setActiveIndex((current) => (current + direction + signals.length) % signals.length);
  };

  return (
    <article
      className={styles.showcase}
      data-tone={multipleTone(hasQualifiedPeak ? signal.outcome.peakMultiple : signal.outcome.currentMultiple)}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        touchOrigin.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchEnd={(event) => {
        const origin = touchOrigin.current;
        touchOrigin.current = null;
        const touch = event.changedTouches[0];
        if (!origin || !touch || signals.length < 2) return;
        const dx = touch.clientX - origin.x;
        const dy = touch.clientY - origin.y;
        if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2) move(dx < 0 ? 1 : -1);
      }}
      onTouchCancel={() => { touchOrigin.current = null; }}
    >
      <div className={styles.atmosphere} aria-hidden="true">
        <svg preserveAspectRatio="none" viewBox="0 0 640 210">
          <title>Known outcome checkpoints, not a price chart</title>
          <defs>
            <pattern height="18" id={`${plotId}-grid`} patternUnits="userSpaceOnUse" width="18">
              <path d="M18 0H0V18" fill="none" stroke="currentColor" strokeOpacity=".11" />
            </pattern>
            <linearGradient id={`${plotId}-fade`} x1="0" x2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity=".06" />
              <stop offset=".5" stopColor="currentColor" stopOpacity=".3" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".03" />
            </linearGradient>
          </defs>
          <rect fill={`url(#${plotId}-grid)`} height="210" width="640" />
          <path className={styles.orbit} d="M-30 166C124 52 258 254 422 112S688 72 702 26" />
          <path className={styles.orbitSecondary} d="M-22 188C140 88 272 236 410 144S612 84 680 58" />
          <path className={styles.checkpointPath} d={checkpoints.path} />
          <path className={styles.checkpointArea} d={`${checkpoints.path}L612 184L28 184Z`} fill={`url(#${plotId}-fade)`} />
          {checkpoints.points.map((point, index) => (
            <g key={`${point.x}:${point.y}`}>
              <circle className={styles.checkpointHalo} cx={point.x} cy={point.y} r="9" />
              <circle className={styles.checkpoint} cx={point.x} cy={point.y} r="3.5" />
              <text className={styles.checkpointLabel} textAnchor={index === 0 ? "start" : index === 2 ? "end" : "middle"} x={point.x} y="202">
                {index === 0 ? "CALL" : index === 1 ? "PEAK" : "NOW"}
              </text>
            </g>
          ))}
        </svg>
        <span className={styles.scanLine} />
      </div>

      <header className={styles.header}>
        <div>
          <span className={styles.rank}>#{String(safeIndex + 1).padStart(2, "0")}</span>
          <div className={styles.identity}>
            <Link href={tokenHref}>{ticker}</Link>
            {signal.asset.name && signal.asset.name !== signal.asset.ticker ? <small>{signal.asset.name}</small> : null}
          </div>
        </div>
        {signals.length > 1 ? (
          <div className={styles.navigation}>
            <span>{safeIndex + 1} / {signals.length}</span>
            <button aria-label="Previous measured call" onClick={() => move(-1)} type="button"><ChevronLeft size={15} /></button>
            <button aria-label="Next measured call" onClick={() => move(1)} type="button"><ChevronRight size={15} /></button>
          </div>
        ) : null}
      </header>

      <div className={styles.content}>
        <section className={styles.evidence}>
          <span>Source evidence · {formatTimestamp(signal.eventAt)}</span>
          <p>{signal.evidence.text || "Exact-contract source evidence captured for this call."}</p>
          <div className={styles.actions}>
            <CopyTokenAddress address={signal.asset.mint} label={shortAddress(signal.asset.mint)} />
            <ActionLink href={tokenHref} mobileLabel="Token" provider="dossier">Open token</ActionLink>
            {signal.asset.chainRef.toLowerCase().startsWith("solana") ? <ActionLink href={`https://gmgn.ai/sol/token/${encodeURIComponent(signal.asset.mint)}`} kind="market" provider="gmgn">GMGN</ActionLink> : null}
            {signal.source.sourceUrl ? <ActionLink href={signal.source.sourceUrl} kind="source" provider={providerForExternalUrl(signal.source.sourceUrl)}>Post</ActionLink> : null}
          </div>
        </section>

        <section className={styles.outcome} aria-label="Measured call outcome">
          <span className={styles.outcomeLabel}>{hasQualifiedPeak ? "ATH touched" : "Measured outcome"}</span>
          <div className={styles.primaryOutcome}>
            <strong>{formatMultiple(hasQualifiedPeak ? signal.outcome.peakMultiple : signal.outcome.currentMultiple)}</strong>
            <em>{formatPercentChange(hasQualifiedPeak ? peakChange : change)}{hasQualifiedPeak ? " peak" : ""}</em>
          </div>
          {hasQualifiedPeak && signal.outcome.currentMultiple !== null ? <div className={styles.retention} data-tone={multipleTone(signal.outcome.currentMultiple)}><span>Now {formatMultiple(signal.outcome.currentMultiple)}</span><em>{formatPercentChange(change)}{retraced ? " · retraced" : " · retained"}</em></div> : null}
          <dl>
            <div><dt>First call</dt><dd>{formatMarketCap(signal.outcome.calledMarketCapUsd)}</dd></div>
            <div><dt>Current</dt><dd>{formatMarketCap(signal.outcome.currentMarketCapUsd)}</dd></div>
            <div><dt>ATH after call</dt><dd>{formatMultiple(signal.outcome.peakMultiple)} <small>{formatPercentChange(peakChange)}</small></dd></div>
          </dl>
          <p>1 call · {signal.call?.mentionCount ?? signal.caller?.totalPosts ?? 1} {(signal.call?.mentionCount ?? signal.caller?.totalPosts ?? 1) === 1 ? "post" : "posts"}</p>
        </section>
      </div>

      <footer className={styles.checkpointStrip}>
        <span><i /> Call recorded</span>
        <span><i /> Peak measured</span>
        <span><i /> Latest measured</span>
      </footer>
    </article>
  );
}

function outcomeCheckpoints(signal: MeasuredSignal) {
  const values = [1, signal.outcome.peakMultiple ?? 1, signal.outcome.currentMultiple ?? 1];
  const min = Math.min(...values, .75);
  const max = Math.max(...values, 1.25);
  const range = Math.max(.25, max - min);
  const xs = [28, 332, 612];
  const points = values.map((value, index) => ({
    x: xs[index],
    y: 170 - ((value - min) / range) * 124,
  }));
  return {
    points,
    path: `M${points[0].x} ${points[0].y.toFixed(1)}C142 ${points[0].y.toFixed(1)} 220 ${points[1].y.toFixed(1)} ${points[1].x} ${points[1].y.toFixed(1)}S500 ${points[2].y.toFixed(1)} ${points[2].x} ${points[2].y.toFixed(1)}`,
  };
}

function percentFromMultiple(value: number | null) {
  return value === null ? null : (value - 1) * 100;
}

function multipleTone(value: number | null) {
  if (value === null || Math.abs(value - 1) < .005) return "neutral";
  return value > 1 ? "positive" : "negative";
}

function formatMultiple(value: number | null) {
  return value === null ? "—" : `${value.toFixed(2)}×`;
}

function formatPercentChange(value: number | null) {
  if (value === null) return "awaiting checkpoint";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

function formatMarketCap(value: number | null) {
  if (value === null) return "—";
  return `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: value >= 1_000_000 ? 2 : 1, notation: "compact" }).format(value)}`;
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { day: "2-digit", hour: "2-digit", minute: "2-digit", month: "short", timeZone: "UTC" }).format(date) + " UTC";
}

function shortAddress(value: string) {
  return value.length > 16 ? `${value.slice(0, 7)}…${value.slice(-5)}` : value;
}
