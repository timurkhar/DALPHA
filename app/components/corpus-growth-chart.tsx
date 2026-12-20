"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  CognitiveChartBackdrop,
  type BrainStatistics,
} from "./procedural-cognitive-field";
import styles from "./corpus-growth-chart.module.css";

export type CorpusMetricKey = "accounts" | "posts" | "tokens" | "relationships" | "signals";
type ChartMode = "total" | "added";

export interface CorpusGrowthValues {
  accounts: number | null;
  posts: number | null;
  tokens: number | null;
  relationships: number | null;
  signals: number | null;
}

export interface CorpusGrowthPoint {
  date: string;
  total: CorpusGrowthValues;
  added: CorpusGrowthValues;
  accountsEstimated?: boolean;
}

const METRICS: Array<{ key: CorpusMetricKey; label: string }> = [
  { key: "posts", label: "Posts" },
  { key: "accounts", label: "Accounts" },
  { key: "tokens", label: "Tokens" },
  { key: "relationships", label: "Relations" },
  { key: "signals", label: "Published" },
];

const LEFT = 58;
const TOP = 42;
const INITIAL_CHART_WIDTH = 800;
const INITIAL_CHART_HEIGHT = 340;
const VIEWPORT_DAYS = 14;
export function CorpusGrowthChart({
  motionPreference = "system",
  series,
}: {
  motionPreference?: "system" | "on";
  series: CorpusGrowthPoint[];
}) {
  const [metric, setMetric] = useState<CorpusMetricKey>("posts");
  const [mode, setMode] = useState<ChartMode>("total");
  const [windowStart, setWindowStart] = useState(Math.max(0, series.length - VIEWPORT_DAYS));
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [chartSize, setChartSize] = useState({ height: INITIAL_CHART_HEIGHT, width: INITIAL_CHART_WIDTH });
  const plotRef = useRef<HTMLDivElement>(null);
  const chartRight = Math.max(LEFT + 80, chartSize.width - 24);
  const chartBottom = Math.max(TOP + 80, chartSize.height - 54);
  const axisLabelY = chartSize.height - 18;
  const visibleSeries = useMemo(
    () => series.slice(windowStart, windowStart + VIEWPORT_DAYS),
    [series, windowStart],
  );
  const safeIndex = activeIndex === null
    ? null
    : Math.min(Math.max(0, activeIndex), Math.max(0, visibleSeries.length - 1));
  const latestWindowStart = Math.max(0, series.length - VIEWPORT_DAYS);
  const canMoveOlder = windowStart > 0;
  const canMoveNewer = windowStart < latestWindowStart;
  const values = useMemo(
    () => visibleSeries.map((point) => point[mode][metric]).filter((value): value is number => value !== null),
    [metric, mode, visibleSeries],
  );
  const rawMin = Math.min(...values, 0);
  const rawMax = Math.max(...values, 1);
  const range = Math.max(1, rawMax - rawMin);
  const domainMin = mode === "added" ? 0 : Math.max(0, rawMin - range * .14);
  const domainMax = rawMax + range * .1;
  const points = visibleSeries.flatMap((point, index) => point[mode][metric] === null ? [] : [{
    index,
    value: point[mode][metric] as number,
    estimated: metric === "accounts" && mode === "total" && point.accountsEstimated === true,
    x: xFor(index, visibleSeries.length, chartRight),
    y: yFor(point[mode][metric] as number, domainMin, domainMax, chartBottom),
  }]);
  const availableIndexes = useMemo(
    () => new Set(points.map((point) => point.index)),
    [points],
  );
  const estimatedPoints = points.filter((point) => point.estimated);
  const firstMeasuredPoint = points.find((point) => !point.estimated);
  const estimatePathPoints = firstMeasuredPoint && estimatedPoints.length
    ? [...estimatedPoints, firstMeasuredPoint]
    : estimatedPoints;
  const measuredPoints = firstMeasuredPoint
    ? points.slice(points.indexOf(firstMeasuredPoint))
    : points.filter((point) => !point.estimated);
  const path = pathFor(measuredPoints);
  const estimatePath = pathFor(estimatePathPoints);
  const allPath = pathFor(points);
  const areaPath = points.length
    ? `${allPath}L${points.at(-1)?.x.toFixed(1)} ${chartBottom}L${points[0].x.toFixed(1)} ${chartBottom}Z`
    : "";
  const active = safeIndex === null ? null : visibleSeries[safeIndex];
  const activePoint = safeIndex === null ? null : points.find((point) => point.index === safeIndex);
  const metricLabel = METRICS.find((item) => item.key === metric)?.label ?? metric;
  const tickIndexes = useMemo(
    () => new Set(axisTickIndexes(visibleSeries.length, chartSize.width < 520 ? 4 : 7)),
    [chartSize.width, visibleSeries.length],
  );
  const cognitiveStatistics = useMemo<BrainStatistics>(() => {
    const latest = series.at(-1)?.total;
    return {
      entities: latest?.tokens ?? latest?.accounts ?? null,
      relations: latest?.relationships ?? null,
      episodes: latest?.posts ?? null,
      narratives: latest?.signals ?? null,
    };
  }, [series]);

  useEffect(() => {
    setWindowStart(latestWindowStart);
    setActiveIndex(null);
  }, [latestWindowStart, series.at(-1)?.date]);

  useEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;
    const observe = () => setChartSize({
      height: Math.max(240, Math.round(plot.clientHeight)),
      width: Math.max(280, Math.round(plot.clientWidth)),
    });
    observe();
    const resizeObserver = new ResizeObserver(observe);
    resizeObserver.observe(plot);
    return () => resizeObserver.disconnect();
  }, [series.length]);

  function moveWindow(direction: "older" | "newer") {
    setWindowStart((current) => direction === "older"
      ? Math.max(0, current - VIEWPORT_DAYS)
      : Math.min(latestWindowStart, current + VIEWPORT_DAYS));
    setActiveIndex(null);
  }

  if (!series.length) {
    return (
      <div className={`${styles.root} ${styles.emptyRoot}`} data-motion-preference={motionPreference}>
        <CognitiveChartBackdrop
          className={styles.cognitiveBackdrop}
          motionPreference={motionPreference}
          statistics={cognitiveStatistics}
        />
        <div className={styles.empty}>
          <strong>Building the latest research view</strong>
          <span>New evidence will appear as soon as the next public snapshot is ready.</span>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.root} data-motion-preference={motionPreference}>
      <CognitiveChartBackdrop
        className={styles.cognitiveBackdrop}
        motionPreference={motionPreference}
        statistics={cognitiveStatistics}
      />
      <div className={styles.controls}>
        <span className={styles.controlLabel}>
          {mode === "total" ? "Total collected" : "Added each day"}
          <small>{mode === "total" ? "Cumulative total at the end of each day" : "New evidence added per day"}</small>
        </span>
        <div className={styles.controlGroups}>
          <div aria-label="Browse history" className={styles.historyNavigator} role="group">
            <button aria-label="Show older dates" disabled={!canMoveOlder} onClick={() => moveWindow("older")} type="button">Older</button>
            <span>{dateRangeLabel(visibleSeries)}</span>
            <button aria-label="Show newer dates" disabled={!canMoveNewer} onClick={() => moveWindow("newer")} type="button">Newer</button>
          </div>
          <div aria-label="Select corpus view" className={styles.commandBar} role="group">
            <button aria-pressed={mode === "total"} onClick={() => setMode("total")} type="button">Total</button>
            <button aria-pressed={mode === "added"} onClick={() => setMode("added")} type="button">Added daily</button>
          </div>
          <div aria-label="Select corpus metric" className={styles.commandBar} role="group">
            {METRICS.map((item) => (
              <button aria-pressed={metric === item.key} key={item.key} onClick={() => setMetric(item.key)} type="button">
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.plot} onMouseLeave={() => setActiveIndex(null)} ref={plotRef}>
        <svg
          aria-label={`${metricLabel} ${mode === "total" ? "stored at the end of each UTC day" : "added per UTC day"}. Use left and right arrow keys to inspect dates.`}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              setActiveIndex((index) => index === null ? Math.max(0, visibleSeries.length - 1) : Math.max(0, index - 1));
            }
            if (event.key === "ArrowRight") {
              event.preventDefault();
              setActiveIndex((index) => index === null ? 0 : Math.min(visibleSeries.length - 1, index + 1));
            }
          }}
          role="img"
          tabIndex={0}
          viewBox={`0 0 ${chartSize.width} ${chartSize.height}`}
        >
          <defs>
            <linearGradient id="corpus-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity=".16" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g aria-hidden="true" className={styles.grid}>
            <path d={`M${LEFT} ${TOP}H${chartRight}M${LEFT} ${(TOP + chartBottom) / 2}H${chartRight}M${LEFT} ${chartBottom}H${chartRight}`} />
            {visibleSeries.map((point, index) => <path d={`M${xFor(index, visibleSeries.length, chartRight)} ${TOP}V${chartBottom}`} key={point.date} />)}
          </g>
          <g aria-hidden="true" className={styles.axis}>
            <text textAnchor="end" x={LEFT - 9} y={TOP + 3}>{compact(domainMax)}</text>
            <text textAnchor="end" x={LEFT - 9} y={(TOP + chartBottom) / 2 + 3}>{compact((domainMin + domainMax) / 2)}</text>
            <text textAnchor="end" x={LEFT - 9} y={chartBottom + 3}>{compact(domainMin)}</text>
            {visibleSeries.map((point, index) => (
              tickIndexes.has(index)
                ? <text key={point.date} textAnchor={index === 0 ? "start" : index === visibleSeries.length - 1 ? "end" : "middle"} x={xFor(index, visibleSeries.length, chartRight)} y={axisLabelY}>{shortDate(point.date)}</text>
                : null
            ))}
          </g>
          {areaPath ? <path className={styles.area} d={areaPath} key={`area:${metric}:${mode}`} /> : null}
          {activePoint ? <path className={styles.cursor} d={`M${activePoint.x} ${TOP}V${chartBottom}`} /> : null}
          <path className={styles.line} data-metric={metric} d={path} key={`line:${metric}:${mode}`} />
          {estimatePath ? <path className={`${styles.line} ${styles.estimatedLine}`} d={estimatePath} key={`estimate:${metric}:${mode}`} /> : null}
          <g className={styles.points} data-metric={metric}>
            {points.map((point) => (
              <circle
                className={point.index === visibleSeries.length - 1 ? styles.latestPoint : undefined}
                cx={point.x}
                cy={point.y}
                key={point.index}
                r={point.index === safeIndex ? 4 : 2.5}
              />
            ))}
          </g>
          <g className={styles.hit}>
            {visibleSeries.map((point, index) => {
              if (!availableIndexes.has(index)) return null;
              const hitWidth = Math.max(30, (chartRight - LEFT) / Math.max(1, visibleSeries.length - 1));
              return (
                <rect
                  aria-label={`Inspect ${longDate(point.date)}`}
                  height={chartBottom - TOP}
                  key={point.date}
                  onFocus={() => setActiveIndex(index)}
                  onMouseEnter={() => setActiveIndex(index)}
                  tabIndex={0}
                  width={hitWidth}
                  x={xFor(index, visibleSeries.length, chartRight) - hitWidth / 2}
                  y={TOP}
                />
              );
            })}
          </g>
        </svg>
        {!points.length ? (
          <div className={styles.metricEmpty}>
            <strong>{metricLabel} history is building</strong>
            <span>The current total is available above. Daily history starts with the first saved coverage snapshot.</span>
          </div>
        ) : null}
        {active ? (
          <div className={styles.tooltip} style={{ left: `${Math.min(91, Math.max(9, (xFor(safeIndex ?? 0, visibleSeries.length, chartRight) / chartSize.width) * 100))}%` }}>
            <strong>{longDate(active.date)}</strong>
            <span><b>{metricLabel} total</b><em data-tone="neutral">{nullable(active.total[metric])}</em></span>
            <span>
              <b>Added that day</b>
              <em data-tone={deltaTone(active.added[metric])}>{delta(active.added[metric])}</em>
            </span>
            <small>{active.accountsEstimated && metric === "accounts" && mode === "total"
              ? "Placeholder before monitored-account history was recorded"
              : mode === "total" ? "Total at the end of this day" : "Added on this day, not a cumulative value"}</small>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function pathFor(points: Array<{ x: number; y: number }>) {
  return points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
}

function axisTickIndexes(count: number, maximum = 7): number[] {
  if (count <= 0) return [];
  if (count <= maximum) return Array.from({ length: count }, (_, index) => index);
  return Array.from(
    new Set(Array.from({ length: maximum }, (_, index) => Math.round(index * (count - 1) / (maximum - 1)))),
  );
}

function dateRangeLabel(series: CorpusGrowthPoint[]): string {
  const first = series[0]?.date;
  const last = series.at(-1)?.date;
  if (!first || !last) return "No dated history";
  return first === last ? shortDate(first) : `${shortDate(first)} – ${shortDate(last)}`;
}

function xFor(index: number, count: number, right: number) {
  return LEFT + (index / Math.max(1, count - 1)) * (right - LEFT);
}

function deltaTone(value: number | null) {
  if (value === null || value === 0) return "neutral";
  return value > 0 ? "positive" : "negative";
}

function yFor(value: number, min: number, max: number, bottom: number) {
  return bottom - ((value - min) / Math.max(1, max - min)) * (bottom - TOP);
}

function shortDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}

function longDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-US", { day: "numeric", month: "long", timeZone: "UTC" }).format(date);
}

function compact(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value < 10 ? 1 : 0,
    notation: value >= 1_000 ? "compact" : "standard",
  }).format(value);
}

function nullable(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("en-US").format(value);
}

function delta(value: number | null) {
  return value === null ? "—" : `+${new Intl.NumberFormat("en-US").format(value)}`;
}
