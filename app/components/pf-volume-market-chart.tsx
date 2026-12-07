"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from "react";

import type {
  PublicTokenChartContextPoint,
  PublicTokenChartFlowPoint,
  PublicTokenSocialMarker,
} from "@/lib/contracts";

import styles from "./pf-volume-market-chart.module.css";

const WIDTH = 920;
const LEFT = 18;
const RIGHT = 66;
const PLOT_WIDTH = WIDTH - LEFT - RIGHT;
const PRICE_TOP = 18;
const PRICE_BOTTOM = 226;
const VOLUME_TOP = 248;
const VOLUME_BOTTOM = 316;
const TIME_AXIS_Y = 328;
const HEIGHT = 350;
const DEFAULT_VISIBLE_BARS = 96;
const RIGHT_PADDING_BARS = 8;

const CANDLE_INTERVALS = [
  { seconds: 3, label: "3s" },
  { seconds: 5, label: "5s" },
  { seconds: 15, label: "15s" },
  { seconds: 30, label: "30s" },
  { seconds: 60, label: "1m" },
  { seconds: 180, label: "3m" },
  { seconds: 300, label: "5m" },
  { seconds: 900, label: "15m" },
  { seconds: 1_800, label: "30m" },
  { seconds: 3_600, label: "1h" },
] as const;

type CandleInterval = (typeof CANDLE_INTERVALS)[number]["seconds"];
type Viewport = { start: number; end: number };
type ChartPoint = {
  time: number;
  flow: PublicTokenChartFlowPoint | null;
  context: PublicTokenChartContextPoint | null;
};

export function PfVolumeMarketChart({
  context,
  flow,
  focusAt,
  socialMarkers = [],
}: {
  context: PublicTokenChartContextPoint[];
  flow: PublicTokenChartFlowPoint[];
  focusAt?: string | number | null;
  socialMarkers?: PublicTokenSocialMarker[];
}) {
  const requestedFocusTime = tokenChartTimestamp(focusAt);
  const [candleInterval, setCandleInterval] = useState<CandleInterval>(3);
  const [pinnedFocusTime, setPinnedFocusTime] = useState<number | null>(requestedFocusTime);
  const [activeTime, setActiveTime] = useState<number | null>(requestedFocusTime);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [priceScale, setPriceScale] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [scalingPrice, setScalingPrice] = useState(false);
  const drag = useRef<{
    clientX: number;
    start: number;
    end: number;
    baseStart: number;
    baseEnd: number;
    width: number;
  } | null>(null);
  const priceDrag = useRef<{
    clientY: number;
    scale: number;
  } | null>(null);
  const normalizedFlow = useMemo(() => normalizeFlowSeries(flow), [flow]);
  const quoteCurrency = normalizedFlow.at(-1)?.quoteCurrency ?? "SOL";
  const isProviderUsd = quoteCurrency === "USD";
  const activeInterval = isProviderUsd
    ? Math.max(1, normalizedFlow.at(-1)?.resolutionSec ?? 300)
    : candleInterval;
  const displayFlow = useMemo(
    () => isProviderUsd ? normalizedFlow : aggregateFlow(normalizedFlow, candleInterval),
    [candleInterval, isProviderUsd, normalizedFlow],
  );

  useEffect(() => {
    setPinnedFocusTime(requestedFocusTime);
    setActiveTime(requestedFocusTime);
  }, [requestedFocusTime]);

  const model = useMemo(
    () => buildModel(displayFlow, context, viewport, priceScale, activeInterval, pinnedFocusTime),
    [activeInterval, context, displayFlow, pinnedFocusTime, priceScale, viewport],
  );
  const active = activeTime === null ? null : nearestChartPoint(model.flow, model.context, activeTime);
  const activeX = active ? model.x(active.time) : null;
  const activeSocial = activeTime === null
    ? null
    : nearestSocialMarker(socialMarkers, activeTime, Math.max(model.duration * 0.02, 15_000));
  const visibleSocial = socialMarkers
    .filter((marker) => marker.time >= model.startTime && marker.time <= model.startTime + model.duration)
    .slice(-20);
  const showingPinnedFocus = pinnedFocusTime !== null && activeTime === pinnedFocusTime;

  function moveCursor(event: PointerEvent<SVGSVGElement>) {
    if (priceDrag.current) {
      const source = priceDrag.current;
      const delta = event.clientY - source.clientY;
      setPriceScale(clamp(source.scale * Math.exp(delta / 180), 0.35, 6));
      return;
    }
    if (drag.current) {
      const source = drag.current;
      const shift = -((event.clientX - source.clientX) / Math.max(source.width, 1)) * (source.end - source.start);
      const duration = source.end - source.start;
      const start = clamp(source.start + shift, source.baseStart, source.baseEnd - duration);
      setViewport({ start, end: start + duration });
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * WIDTH;
    const ratio = clamp((localX - LEFT) / PLOT_WIDTH, 0, 1);
    setActiveTime(model.startTime + ratio * model.duration);
  }

  function beginPan(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * WIDTH;
    if (localX >= WIDTH - RIGHT) {
      priceDrag.current = {
        clientY: event.clientY,
        scale: priceScale,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      setScalingPrice(true);
      return;
    }
    drag.current = {
      clientX: event.clientX,
      start: model.startTime,
      end: model.startTime + model.duration,
      baseStart: model.baseStartTime,
      baseEnd: model.baseEndTime,
      width: rect.width * (PLOT_WIDTH / WIDTH),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function endPan(event: PointerEvent<SVGSVGElement>) {
    drag.current = null;
    priceDrag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    setScalingPrice(false);
  }

  function zoomChart(event: WheelEvent<SVGSVGElement>) {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * WIDTH;
    const ratio = clamp((localX - LEFT) / PLOT_WIDTH, 0, 1);
    zoomViewport(event.deltaY > 0 ? 1.22 : 0.82, ratio);
  }

  function zoomViewport(factor: number, ratio = 0.5) {
    const maximumDuration = Math.max(model.baseEndTime - model.baseStartTime, 1);
    const minimumDuration = Math.min(
      maximumDuration,
      Math.max(activeInterval * 1_000 * 8, 15_000),
    );
    const nextDuration = clamp(
      model.duration * factor,
      minimumDuration,
      maximumDuration,
    );
    const anchor = model.startTime + ratio * model.duration;
    let start = anchor - ratio * nextDuration;
    start = clamp(start, model.baseStartTime, model.baseEndTime - nextDuration);
    setViewport({ start, end: start + nextDuration });
    setPinnedFocusTime(null);
  }

  function resetChart() {
    setViewport(null);
    setPriceScale(1);
    setPinnedFocusTime(null);
  }

  function moveCursorByKeyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const times = model.times;
    if (!times.length) return;
    const current = activeTime === null ? times.length - 1 : nearestTimeIndex(times, activeTime);
    const offset = event.key === "ArrowRight" ? 1 : -1;
    setActiveTime(times[clamp(current + offset, 0, times.length - 1)]);
  }

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.legend} aria-label="Chart legend">
          <span><i className={styles.candleUp} /> market cap</span>
          {isProviderUsd ? (
            <span><i className={styles.totalVolume} /> volume</span>
          ) : (
            <>
              <span><i className={styles.buy} /> buy</span>
              <span><i className={styles.sell} /> sell</span>
            </>
          )}
        </div>
        <div className={styles.controls}>
          {!isProviderUsd ? (
            <div className={styles.rangeControl}>
              <span>Candle</span>
              <div className={styles.interval} aria-label="Candle interval">
                {CANDLE_INTERVALS.map(({ seconds, label }) => (
                  <button
                    aria-pressed={candleInterval === seconds}
                    key={seconds}
                    onClick={() => {
                      setCandleInterval(seconds);
                      setViewport(null);
                      setActiveTime(null);
                    }}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className={styles.zoomControls} aria-label="Chart zoom controls">
            <button aria-label="Zoom out" onClick={() => zoomViewport(1.35)} type="button">−</button>
            <button aria-label="Zoom in" onClick={() => zoomViewport(.72)} type="button">+</button>
            <button disabled={!viewport && priceScale === 1} onClick={resetChart} type="button">Reset</button>
          </div>
        </div>
      </div>
      <div className={styles.navigationHint}>
        {isProviderUsd ? `Native ${formatResolution(activeInterval)} candles` : `${formatResolution(candleInterval)} candle`}
        {" · "}drag chart to pan · wheel/trackpad zoom at cursor · drag right MCAP scale
      </div>

      {pinnedFocusTime !== null ? (
        <div className={styles.focusNotice} role="status">
          <span><i aria-hidden="true" /> Event focus</span>
          <strong>{formatFocusTime(pinnedFocusTime)}</strong>
          <small>{focusCoverageLabel(pinnedFocusTime, model.startTime, model.startTime + model.duration, model.flow[0]?.resolutionSec)}</small>
          <button
            onClick={() => {
              setPinnedFocusTime(null);
              setActiveTime(null);
            }}
            type="button"
          >
            Clear focus
          </button>
        </div>
      ) : null}

      <div className={styles.canvas}>
        <svg
          aria-label="Market cap and buy and sell flow chart with one shared time axis"
          className={[
            dragging ? styles.dragging : "",
            scalingPrice ? styles.scalingPrice : "",
          ].filter(Boolean).join(" ") || undefined}
          onBlur={() => setActiveTime(pinnedFocusTime)}
          onDoubleClick={resetChart}
          onKeyDown={moveCursorByKeyboard}
          onPointerCancel={endPan}
          onPointerDown={beginPan}
          onPointerLeave={() => setActiveTime(pinnedFocusTime)}
          onPointerMove={moveCursor}
          onPointerUp={endPan}
          onWheel={zoomChart}
          preserveAspectRatio="none"
          role="img"
          tabIndex={0}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        >
          <g className={styles.grid}>
            {model.priceTicks.map((tick) => (
              <g key={tick.value}>
                <line x1={LEFT} x2={WIDTH - RIGHT} y1={tick.y} y2={tick.y} />
                <text className={styles.marketTick} x={WIDTH - RIGHT + 8} y={tick.y + 3}>
                  {formatQuoteCompact(tick.value, quoteCurrency)}
                </text>
              </g>
            ))}
            <line x1={LEFT} x2={WIDTH - RIGHT} y1={VOLUME_BOTTOM} y2={VOLUME_BOTTOM} />
            <text className={`${styles.axisTitle} ${styles.marketAxisTitle}`} x={WIDTH - RIGHT} y={PRICE_TOP - 5}>
              {isProviderUsd ? "MCAP · USD" : "MCAP · SOL"}
            </text>
            <text className={styles.axisTitle} x={LEFT} y={VOLUME_TOP - 7}>
              {isProviderUsd ? "VOLUME · USD" : "BUY / SELL · SOL"}
            </text>
          </g>

          <g className={styles.candles}>
            {model.candles.map((candle) => (
              <g className={candle.up ? styles.up : styles.down} key={candle.key}>
                {candle.hasUpperWick ? (
                  <line x1={candle.x} x2={candle.x} y1={candle.highY} y2={candle.bodyTopY} />
                ) : null}
                {candle.hasLowerWick ? (
                  <line x1={candle.x} x2={candle.x} y1={candle.bodyBottomY} y2={candle.lowY} />
                ) : null}
                {candle.doji ? (
                  <line
                    className={styles.doji}
                    x1={candle.x - candle.width / 2}
                    x2={candle.x + candle.width / 2}
                    y1={candle.bodyMidY}
                    y2={candle.bodyMidY}
                  />
                ) : (
                  <rect
                    height={candle.bodyHeight}
                    width={candle.width}
                    x={candle.x - candle.width / 2}
                    y={candle.bodyTopY}
                  />
                )}
              </g>
            ))}
          </g>

          <g className={styles.volumes}>
            {model.volumes.map((volume) => (
              <g key={volume.key}>
                <rect className={styles.buyBar} height={volume.buyHeight} width={volume.width} x={volume.x} y={VOLUME_BOTTOM - volume.buyHeight} />
                <rect className={styles.sellBar} height={volume.sellHeight} width={volume.width} x={volume.x} y={VOLUME_BOTTOM - volume.buyHeight - volume.sellHeight} />
                <rect className={styles.totalVolumeBar} height={volume.totalHeight} width={volume.width} x={volume.x} y={VOLUME_BOTTOM - volume.totalHeight} />
              </g>
            ))}
          </g>

          <g className={styles.socialMarkers}>
            {visibleSocial.map((marker, index) => {
              const markerX = model.x(marker.time);
              return (
                <g key={marker.key}>
                  <line x1={markerX} x2={markerX} y1={PRICE_TOP} y2={VOLUME_BOTTOM} />
                  <circle cx={markerX} cy={VOLUME_TOP - 8} r="5" />
                  <text x={markerX} y={VOLUME_TOP - 5}>X{index + 1}</text>
                </g>
              );
            })}
          </g>

          <g className={styles.timeAxis}>
            {model.timeTicks.map((tick) => (
              <g key={tick.time}>
                <line x1={tick.x} x2={tick.x} y1={TIME_AXIS_Y} y2={TIME_AXIS_Y + 5} />
                <text x={tick.x} y={TIME_AXIS_Y + 17}>{formatTime(tick.time, model.duration)}</text>
              </g>
            ))}
          </g>

          {active && activeX !== null ? (
            <g className={`${styles.cursor} ${showingPinnedFocus ? styles.focusCursor : ""}`}>
              <line x1={activeX} x2={activeX} y1={PRICE_TOP} y2={VOLUME_BOTTOM} />
              <circle cx={activeX} cy={active.flow?.close === null || active.flow?.close === undefined ? PRICE_BOTTOM : model.priceY(active.flow.close)} r="4" />
            </g>
          ) : null}

          <rect
            aria-hidden="true"
            className={styles.priceScaleZone}
            height={PRICE_BOTTOM - PRICE_TOP}
            width={RIGHT}
            x={WIDTH - RIGHT}
            y={PRICE_TOP}
          />
        </svg>

        {active && activeX !== null ? (
          <ChartTooltip
            active={active}
            alignRight={activeX > WIDTH * 0.66}
            leftPercent={(activeX / WIDTH) * 100}
            quoteCurrency={quoteCurrency}
            social={activeSocial}
          />
        ) : null}
      </div>

      <div className={styles.latest}>
        <Metric label="Holder score" value={formatMaybeScore(model.latestContext?.holderScore)} />
        <Metric label="Holders" value={formatMaybeInteger(model.latestContext?.holderCount)} />
        <Metric label="Trading" value={formatMaybeInteger(model.latestContext?.tradingHolderCount)} />
        <Metric label="Top 10" value={formatMaybePercent(model.latestContext?.top10Percent)} />
        <Metric label="System rank" value={formatMaybeScore(model.latestContext?.systemRank)} tone={rankTone(model.latestContext?.rankStatus ?? null, model.latestContext?.systemRank ?? null)} />
      </div>

      {socialMarkers.length ? (
        <div className={styles.socialCallList} aria-label="Stored social signals on this chart">
          {socialMarkers.slice(-6).reverse().map((marker) => (
            <a
              href={marker.sourceUrl || undefined}
              key={marker.key}
              rel="noreferrer"
              target={marker.sourceUrl ? "_blank" : undefined}
            >
              <span>@{marker.handle.replace(/^@/, "")}</span>
              <strong>{humanize(marker.role)}</strong>
              <small>{marker.summary || formatFocusTime(marker.time)}</small>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ChartTooltip({
  active,
  alignRight,
  leftPercent,
  quoteCurrency,
  social,
}: {
  active: ChartPoint;
  alignRight: boolean;
  leftPercent: number;
  quoteCurrency: "SOL" | "USD";
  social: PublicTokenSocialMarker | null;
}) {
  const flow = active.flow;
  return (
    <div
      className={`${styles.tooltip} ${alignRight ? styles.tooltipRight : ""}`}
      style={{ left: `${leftPercent}%` }}
    >
      <strong>{formatTooltipTime(active.time)}</strong>
      <div>
        <Metric label="MCap" value={formatMaybeQuote(flow?.close, quoteCurrency)} />
        {quoteCurrency === "USD" ? (
          <Metric label="Volume" value={formatMaybeQuote(flow?.grossSol, quoteCurrency)} />
        ) : (
          <>
            <Metric label="Buy" value={formatMaybeQuote(flow?.buySol, quoteCurrency)} tone={styles.positiveText} />
            <Metric label="Sell" value={formatMaybeQuote(flow?.sellSol, quoteCurrency)} tone={styles.negativeText} />
          </>
        )}
      </div>
      {social ? (
        <div className={styles.tooltipSocial}>
          <span>Social signal · @{social.handle.replace(/^@/, "")}</span>
          <strong>{humanize(social.role)}</strong>
          <p>{social.summary || "Stored exact-token social evidence"}</p>
        </div>
      ) : null}
    </div>
  );
}

function Metric({
  label,
  tone,
  value,
}: {
  label: string;
  tone?: string;
  value: string;
}) {
  return <span><small>{label}</small><b className={tone}>{value}</b></span>;
}

function aggregateFlow(
  source: PublicTokenChartFlowPoint[],
  intervalSec: CandleInterval,
): PublicTokenChartFlowPoint[] {
  const ordered = source.filter((point) => point.time > 0).sort((left, right) => left.time - right.time);
  if (!ordered.length || intervalSec === 3) return ordered;
  const intervalMs = intervalSec * 1_000;
  const buckets = new Map<number, PublicTokenChartFlowPoint[]>();
  for (const point of ordered) {
    const bucket = Math.floor(Math.max(0, point.time - 1) / intervalMs) * intervalMs + intervalMs;
    const values = buckets.get(bucket) ?? [];
    values.push(point);
    buckets.set(bucket, values);
  }
  return [...buckets.entries()].map(([time, points]) => {
    const first = points[0];
    const last = points[points.length - 1];
    const prices = points.flatMap((point) => [point.open, point.high, point.low, point.close])
      .filter((value): value is number => value !== null && Number.isFinite(value));
    const open = points.find((point) => point.open !== null)?.open ?? points.find((point) => point.close !== null)?.close ?? null;
    const close = [...points].reverse().find((point) => point.close !== null)?.close ?? open;
    return {
      bucketSeq: Math.floor(time / intervalMs),
      time,
      source: last.source ?? first.source,
      fidelity: last.fidelity ?? first.fidelity,
      resolutionSec: intervalSec,
      quoteCurrency: last.quoteCurrency,
      open,
      high: prices.length ? Math.max(...prices) : null,
      low: prices.length ? Math.min(...prices) : null,
      close,
      buySol: points.reduce((total, point) => total + point.buySol, 0),
      sellSol: points.reduce((total, point) => total + point.sellSol, 0),
      grossSol: points.reduce((total, point) => total + point.grossSol, 0),
      netSol: points.reduce((total, point) => total + point.netSol, 0),
      eventCount: points.reduce((total, point) => total + point.eventCount, 0),
    };
  });
}

function normalizeFlowSeries(source: PublicTokenChartFlowPoint[]): PublicTokenChartFlowPoint[] {
  const ordered = source
    .filter((point) => point.time > 0)
    .sort((left, right) => left.time - right.time);
  const freshest = ordered.at(-1);
  if (!freshest) return [];

  const currency = freshest.quoteCurrency;
  const freshestKey = `${freshest.source ?? "unknown"}:${freshest.fidelity ?? "unknown"}`;
  const streams = new Map<string, Map<number, PublicTokenChartFlowPoint>>();
  for (const point of ordered) {
    if (point.quoteCurrency !== currency) continue;
    const key = `${point.source ?? "unknown"}:${point.fidelity ?? "unknown"}`;
    const stream = streams.get(key) ?? new Map<number, PublicTokenChartFlowPoint>();
    stream.set(point.time, point);
    streams.set(key, stream);
  }

  const rankedStreams = [...streams.entries()]
    .map(([key, stream]) => ({
      key,
      points: [...stream.values()].sort((left, right) => left.time - right.time),
    }))
    .filter((stream) => stream.points.length)
    .sort((left, right) => (
      Number(right.key === freshestKey) - Number(left.key === freshestKey)
      || (right.points.at(-1)?.time ?? 0) - (left.points.at(-1)?.time ?? 0)
    ));

  const stitched: PublicTokenChartFlowPoint[] = [];
  let boundary = Number.POSITIVE_INFINITY;
  for (const stream of rankedStreams) {
    const nonOverlapping = stream.points.filter((point) => point.time < boundary);
    if (!nonOverlapping.length) continue;
    stitched.push(...nonOverlapping);
    boundary = nonOverlapping[0].time;
  }
  return stitched.sort((left, right) => left.time - right.time);
}

function buildModel(
  sourceFlow: PublicTokenChartFlowPoint[],
  sourceContext: PublicTokenChartContextPoint[],
  viewport: Viewport | null,
  priceScale: number,
  intervalSec: number,
  focusTime: number | null,
) {
  const validFlow = sourceFlow.filter((point) => point.time > 0 && point.close !== null);
  const validContext = sourceContext.filter((point) => point.time > 0);
  const allTimes = (
    validFlow.length ? validFlow.map((point) => point.time) : validContext.map((point) => point.time)
  ).sort((a, b) => a - b);
  const dataEndTime = allTimes[allTimes.length - 1] ?? Date.now();
  const dataStartTime = allTimes[0] ?? dataEndTime - 60_000;
  const intervalMs = Math.max(1_000, intervalSec * 1_000);
  const defaultVisibleDuration = intervalMs * DEFAULT_VISIBLE_BARS;
  const futurePadding = Math.min(
    intervalMs * RIGHT_PADDING_BARS,
    defaultVisibleDuration * 0.12,
  );
  const baseFlow = validFlow;
  const baseContext = validContext;
  const baseStartTime = dataStartTime;
  const baseEndTime = dataEndTime + futurePadding;
  const baseDuration = Math.max(1, baseEndTime - baseStartTime);
  const requestedViewportDuration = viewport
    ? viewport.end - viewport.start
    : defaultVisibleDuration;
  const viewportDuration = clamp(requestedViewportDuration, 1, baseDuration);
  const defaultViewportStart = focusTime !== null
    ? focusTime - viewportDuration / 2
    : baseEndTime - viewportDuration;
  const viewportStart = clamp(
    viewport?.start ?? defaultViewportStart,
    baseStartTime,
    baseEndTime - viewportDuration,
  );
  const viewportEnd = viewportStart + viewportDuration;
  const flow = baseFlow.filter((point) => point.time >= viewportStart && point.time <= viewportEnd);
  const context = baseContext.filter((point) => point.time >= viewportStart && point.time <= viewportEnd);
  const visibleTimes = [...flow.map((point) => point.time), ...context.map((point) => point.time)].sort((a, b) => a - b);
  const startTime = viewportStart;
  const duration = Math.max(1, viewportEnd - viewportStart);
  const x = (time: number) => LEFT + ((time - startTime) / duration) * PLOT_WIDTH;

  const normalized = flow.map((point) => {
    const close = point.close as number;
    const open = point.open ?? close;
    return {
      ...point,
      close,
      open,
      high: Math.max(point.high ?? close, open, close),
      low: Math.min(point.low ?? close, open, close),
    };
  });
  const rawHigh = normalized.length ? Math.max(...normalized.map((point) => point.high)) : 1;
  const floor = normalized.length ? Math.min(...normalized.map((point) => point.low)) : 0;
  const ceiling = normalized.length ? rawHigh : 1;
  const padding = Math.max((ceiling - floor) * 0.08, ceiling * 0.005, 0.001);
  const autoLow = Math.max(0, floor - padding);
  const autoHigh = ceiling + padding;
  const autoSpan = Math.max(autoHigh - autoLow, 0.000001);
  const priceCenter = (autoHigh + autoLow) / 2;
  const scaledSpan = autoSpan * priceScale;
  const priceLow = Math.max(0, priceCenter - scaledSpan / 2);
  const priceHigh = priceLow + scaledSpan;
  const priceSpan = Math.max(priceHigh - priceLow, 0.000001);
  const priceY = (value: number) => PRICE_BOTTOM - ((value - priceLow) / priceSpan) * (PRICE_BOTTOM - PRICE_TOP);
  const nominalSlot = (intervalMs / duration) * PLOT_WIDTH;
  const candleWidth = clamp(nominalSlot * 0.58, 0.8, 10);
  const volumeWidth = clamp(nominalSlot * 0.72, 0.8, 11);
  const maxVolume = Math.max(...normalized.map((point) => Math.max(point.grossSol, point.buySol + point.sellSol)), 0.000001);

  const priceTicks = Array.from({ length: 4 }, (_, index) => {
    const ratio = index / 3;
    const value = priceHigh - ratio * priceSpan;
    return { value, y: PRICE_TOP + ratio * (PRICE_BOTTOM - PRICE_TOP) };
  });
  const timeTicks = Array.from({ length: 5 }, (_, index) => {
    const ratio = index / 4;
    const time = startTime + ratio * duration;
    return { time, x: LEFT + ratio * PLOT_WIDTH };
  });

  return {
    flow,
    context,
    startTime,
    duration,
    baseStartTime,
    baseEndTime,
    x,
    priceY,
    times: visibleTimes,
    candles: normalized.map((point) => ({
      ...candleGeometry(point, x(point.time), candleWidth, priceY),
      key: `${point.bucketSeq}:${point.time}`,
    })),
    volumes: normalized.map((point) => {
      const available = VOLUME_BOTTOM - VOLUME_TOP;
      return {
        key: `${point.bucketSeq}:${point.time}`,
        x: x(point.time) - volumeWidth / 2,
        width: volumeWidth,
        buyHeight: (point.buySol / maxVolume) * available,
        sellHeight: (point.sellSol / maxVolume) * available,
        totalHeight: point.buySol + point.sellSol > 0 ? 0 : (point.grossSol / maxVolume) * available,
      };
    }),
    priceTicks,
    timeTicks,
    latestContext: validContext.at(-1) ?? null,
  };
}

function candleGeometry(
  point: {
    open: number;
    high: number;
    low: number;
    close: number;
  },
  x: number,
  width: number,
  priceY: (value: number) => number,
) {
  const openY = priceY(point.open);
  const closeY = priceY(point.close);
  const highY = priceY(point.high);
  const lowY = priceY(point.low);
  const bodyTopY = Math.min(openY, closeY);
  const bodyBottomY = Math.max(openY, closeY);
  const bodyHeight = bodyBottomY - bodyTopY;
  return {
    x,
    width,
    highY,
    lowY,
    bodyTopY,
    bodyBottomY,
    bodyMidY: (bodyTopY + bodyBottomY) / 2,
    bodyHeight: Math.max(1, bodyHeight),
    doji: bodyHeight < 1,
    hasUpperWick: bodyTopY - highY >= 0.35,
    hasLowerWick: lowY - bodyBottomY >= 0.35,
    up: point.close >= point.open,
  };
}

function nearestChartPoint(
  flow: PublicTokenChartFlowPoint[],
  context: PublicTokenChartContextPoint[],
  time: number,
): ChartPoint | null {
  const flowPoint = nearestPoint(flow, time);
  const contextPoint = nearestPoint(context, time);
  if (!flowPoint && !contextPoint) return null;
  const chosenTime = flowPoint && contextPoint
    ? Math.abs(flowPoint.time - time) <= Math.abs(contextPoint.time - time) ? flowPoint.time : contextPoint.time
    : flowPoint?.time ?? contextPoint?.time ?? time;
  return {
    time: chosenTime,
    flow: nearestPoint(flow, chosenTime),
    context: nearestPoint(context, chosenTime),
  };
}

function nearestPoint<T extends { time: number }>(points: T[], time: number): T | null {
  let nearest: T | null = null;
  let distance = Number.POSITIVE_INFINITY;
  for (const point of points) {
    const current = Math.abs(point.time - time);
    if (current < distance) {
      nearest = point;
      distance = current;
    }
  }
  return nearest;
}

function nearestSocialMarker(
  markers: PublicTokenSocialMarker[],
  time: number,
  maximumDistance: number,
): PublicTokenSocialMarker | null {
  const nearest = nearestPoint(markers, time);
  return nearest && Math.abs(nearest.time - time) <= maximumDistance ? nearest : null;
}

function nearestTimeIndex(times: number[], time: number): number {
  let index = 0;
  let distance = Number.POSITIVE_INFINITY;
  times.forEach((candidate, candidateIndex) => {
    const current = Math.abs(candidate - time);
    if (current < distance) {
      distance = current;
      index = candidateIndex;
    }
  });
  return index;
}

function rankTone(status: string | null, score: number | null): string {
  if (score === null) return styles.rankUnknown;
  if (status === "quarantine" || score < 15) return styles.rankNegative;
  if (status === "confirmed" && score >= 40) return styles.rankPositive;
  return styles.rankWarning;
}

function formatCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  if (Math.abs(value) >= 100) return value.toFixed(0);
  return value.toFixed(value >= 10 ? 1 : 2);
}

function formatQuoteCompact(value: number, currency: "SOL" | "USD"): string {
  return currency === "USD" ? `$${formatCompact(value)}` : formatCompact(value);
}

function formatMaybeQuote(
  value: number | null | undefined,
  currency: "SOL" | "USD",
): string {
  if (value === null || value === undefined) return "—";
  return currency === "USD" ? `$${formatCompact(value)}` : `${formatCompact(value)} SOL`;
}

function formatMaybeScore(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : value.toFixed(Math.abs(value % 1) > 0.05 ? 1 : 0);
}

function formatMaybeInteger(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : Math.round(value).toLocaleString("en-US");
}

function formatMaybePercent(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : `${value.toFixed(value >= 10 ? 0 : 1)}%`;
}

function formatTime(time: number, duration: number): string {
  const date = new Date(time);
  return Number.isNaN(date.getTime())
    ? "—"
    : duration >= 86_400_000
      ? date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
      : date.toLocaleTimeString("en-US", { hour: "2-digit", hour12: false, minute: "2-digit", timeZone: "UTC" });
}

function formatTooltipTime(time: number): string {
  const date = new Date(time);
  return Number.isNaN(date.getTime())
    ? "Producer time unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZone: "UTC",
      }).format(date) + " UTC";
}

function formatFocusTime(value: number): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(new Date(value)) + " UTC";
}

function focusCoverageLabel(
  value: number,
  start: number,
  end: number,
  resolutionSec: number | null | undefined,
): string {
  return value >= start && value <= end
    ? `nearest ${formatResolution(resolutionSec ?? 3)} candle`
    : "nearest available candle in stored coverage";
}

function formatResolution(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)}m`;
  return `${Math.round(seconds / 3_600)}h`;
}

function humanize(value: string | null | undefined): string {
  if (!value) return "—";
  return value.replaceAll("_", " ");
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function tokenChartTimestamp(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return numeric < 1_000_000_000_000 ? numeric * 1_000 : numeric;
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}
