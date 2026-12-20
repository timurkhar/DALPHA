"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  parseRobinhoodCandleEvent,
  parseRobinhoodCandleView,
  type RobinhoodCandle,
  type RobinhoodCandleView,
} from "@/lib/robinhood-market-contract";

import styles from "./robinhood-live-market-chart.module.css";

const WIDTH = 1_000;
const HEIGHT = 390;
const LEFT = 18;
const RIGHT = 78;
const TOP = 20;
const PRICE_BOTTOM = 270;
const VOLUME_TOP = 292;
const BOTTOM = 354;
const POLLING_FALLBACK_MS = 10_000;

export function RobinhoodLiveMarketChart({ initial }: { initial: RobinhoodCandleView }) {
  const [candles, setCandles] = useState(initial.items);
  const [active, setActive] = useState<number | null>(null);
  const cursor = useRef(Number(initial.producerSequence));
  const address = initial.token;

  useEffect(() => {
    setCandles(initial.items);
    cursor.current = Number(initial.producerSequence);
  }, [initial.items, initial.producerSequence, address]);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | null = null;
    const url = new URL(`/api/live/chains/robinhood/tokens/${address}/chart/stream`, window.location.origin);
    url.searchParams.set("afterSequence", String(cursor.current));
    const source = new EventSource(url);
    const readSnapshot = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const response = await fetch(
          `/api/live/chains/robinhood/tokens/${address}/chart?limit=5000`,
          { cache: "no-store" },
        );
        const next = parseRobinhoodCandleView(
          await response.json().catch(() => null),
          address,
        );
        if (!response.ok || !next || Number(next.producerSequence) < cursor.current) return;
        cursor.current = Number(next.producerSequence);
        setCandles(next.items);
      } catch {
        // Keep the last contract-valid candle set while polling recovers.
      }
    };
    const enterPollingFallback = () => {
      source.close();
      if (pollTimer !== null) return;
      void readSnapshot();
      pollTimer = window.setInterval(() => void readSnapshot(), POLLING_FALLBACK_MS);
    };
    const accept = (message: MessageEvent<string>) => {
      try {
        const event = parseRobinhoodCandleEvent(JSON.parse(message.data), address);
        if (!event || event.sequence <= cursor.current) return;
        cursor.current = event.sequence;
        setCandles((current) => {
          if (event.removedAt !== null) return current.filter((item) => Number(item.time) !== event.removedAt);
          if (!event.candle) return current;
          const index = current.findIndex((item) => item.time === event.candle!.time && item.quote_address === event.candle!.quote_address);
          const next = index < 0 ? [...current, event.candle] : current.map((item, itemIndex) => itemIndex === index ? event.candle! : item);
          return next.sort((a, b) => Number(a.time) - Number(b.time)).slice(-5_000);
        });
      } catch {
        // Keep the last contract-valid chart.
      }
    };
    source.addEventListener("market_activity_snapshot", accept as EventListener);
    source.addEventListener("trade_bucket_closed", accept as EventListener);
    source.addEventListener("candle_removed", accept as EventListener);
    source.onerror = enterPollingFallback;
    return () => {
      cancelled = true;
      source.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [address]);

  const visible = useMemo(() => candles.slice(-160), [candles]);
  const model = useMemo(() => chartModel(visible), [visible]);
  const selected = active === null ? visible.at(-1) ?? null : visible[active] ?? null;
  if (!visible.length) return <div className={styles.empty}>Waiting for the first canonical Robinhood Chain execution bucket.</div>;

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <div><span>Quote market</span><strong>{short(initial.items.at(-1)?.quote_address ?? null)}</strong></div>
        <div><span>Resolution</span><strong>3 seconds</strong></div>
        <div><span>Producer cursor</span><strong>{cursor.current}</strong></div>
        <div><span>Freshness</span><strong data-freshness={initial.freshness}>{initial.freshness}</strong></div>
      </div>
      <div className={styles.canvas}>
        <svg
          aria-label="Robinhood Chain 3-second execution price and quote volume"
          onMouseLeave={() => setActive(null)}
          onMouseMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = ((event.clientX - bounds.left) / Math.max(1, bounds.width)) * WIDTH;
            setActive(Math.max(0, Math.min(visible.length - 1, Math.floor(((x - LEFT) / (WIDTH - LEFT - RIGHT)) * visible.length))));
          }}
          role="img"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        >
          <g className={styles.grid}>
            {[0, 1, 2, 3, 4].map((step) => {
              const y = TOP + ((PRICE_BOTTOM - TOP) / 4) * step;
              const price = model.max - ((model.max - model.min) / 4) * step;
              return <g key={step}><line x1={LEFT} x2={WIDTH - RIGHT} y1={y} y2={y} /><text x={WIDTH - RIGHT + 8} y={y + 3}>{compact(price)}</text></g>;
            })}
            <line x1={LEFT} x2={WIDTH - RIGHT} y1={VOLUME_TOP} y2={VOLUME_TOP} />
          </g>
          <g>
            {visible.map((candle, index) => {
              const x = model.x(index);
              const up = Number(candle.close) >= Number(candle.open);
              const bodyTop = model.y(Math.max(Number(candle.open), Number(candle.close)));
              const bodyBottom = model.y(Math.min(Number(candle.open), Number(candle.close)));
              const volumeHeight = model.volume(Number(candle.volume_quote));
              return <g className={up ? styles.up : styles.down} key={`${candle.quote_address}:${candle.time}`} opacity={candle.synthetic ? .35 : 1}>
                <line x1={x} x2={x} y1={model.y(Number(candle.high))} y2={model.y(Number(candle.low))} />
                <rect height={Math.max(1, bodyBottom - bodyTop)} width={model.width} x={x - model.width / 2} y={bodyTop} />
                <rect className={styles.volume} height={volumeHeight} width={Math.max(1, model.width)} x={x - model.width / 2} y={BOTTOM - volumeHeight} />
              </g>;
            })}
          </g>
          {active !== null ? <line className={styles.cursor} x1={model.x(active)} x2={model.x(active)} y1={TOP} y2={BOTTOM} /> : null}
          <text className={styles.axisTitle} x={LEFT} y={13}>EXECUTION PRICE · EXPLICIT QUOTE</text>
          <text className={styles.axisTitle} x={LEFT} y={286}>QUOTE VOLUME</text>
        </svg>
        {selected ? <CandleReadout candle={selected} /> : null}
      </div>
      <p className={styles.note}>Candles come from stored canonical Swap events. Synthetic carry-forward buckets are dimmed and always have zero trades and volume.</p>
    </div>
  );
}

function CandleReadout({ candle }: { candle: RobinhoodCandle }) {
  return <aside className={styles.readout}>
    <time>{new Date(Number(candle.time) * 1_000).toLocaleString()}</time>
    <span>O <b>{compact(Number(candle.open))}</b></span><span>H <b>{compact(Number(candle.high))}</b></span>
    <span>L <b>{compact(Number(candle.low))}</b></span><span>C <b>{compact(Number(candle.close))}</b></span>
    <span>Volume <b>{compact(Number(candle.volume_quote))}</b></span><span>Trades <b>{candle.trades}</b></span>
    <small>{candle.finality} · revision {candle.revision}{candle.synthetic ? " · synthetic" : ""}</small>
  </aside>;
}

function chartModel(candles: RobinhoodCandle[]) {
  const lows = candles.map((item) => Number(item.low)).filter(Number.isFinite);
  const highs = candles.map((item) => Number(item.high)).filter(Number.isFinite);
  const minimum = Math.min(...lows);
  const maximum = Math.max(...highs);
  const pad = Math.max((maximum - minimum) * .08, Math.abs(maximum) * .0001, 1e-12);
  const min = minimum - pad;
  const max = maximum + pad;
  const maxVolume = Math.max(...candles.map((item) => Number(item.volume_quote)).filter(Number.isFinite), 1e-12);
  const plotWidth = WIDTH - LEFT - RIGHT;
  const step = plotWidth / Math.max(candles.length, 1);
  return {
    min,
    max,
    width: Math.max(1, Math.min(7, step * .62)),
    x: (index: number) => LEFT + step * (index + .5),
    y: (price: number) => TOP + ((max - price) / Math.max(max - min, 1e-12)) * (PRICE_BOTTOM - TOP),
    volume: (value: number) => Math.max(0, (value / maxVolume) * (BOTTOM - VOLUME_TOP)),
  };
}

function compact(value: number) { return Number.isFinite(value) ? Intl.NumberFormat("en", { notation: Math.abs(value) >= 10_000 ? "compact" : "standard", maximumSignificantDigits: 6 }).format(value) : "—"; }
function short(value: string | null) { return value ? `${value.slice(0, 8)}…${value.slice(-6)}` : "not available"; }
