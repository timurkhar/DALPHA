"use client";

import { useMemo, useState } from "react";

type MetricKey = "accounts" | "posts" | "tokens" | "relationships" | "signals";

export interface DailyActivityPoint {
  date: string;
  accounts: number | null;
  posts: number | null;
  tokens: number | null;
  relationships: number | null;
  signals: number | null;
}

const METRICS: Array<{ key: MetricKey; label: string }> = [
  { key: "posts", label: "Posts" },
  { key: "accounts", label: "Accounts" },
  { key: "tokens", label: "Tokens" },
  { key: "relationships", label: "Relations" },
  { key: "signals", label: "Signals" },
];
const LEFT = 54;
const RIGHT = 774;
const TOP = 28;
const BOTTOM = 174;

export function DailyActivityChart({ series }: { series: DailyActivityPoint[] }) {
  const [metric, setMetric] = useState<MetricKey>("posts");
  const [activeIndex, setActiveIndex] = useState(Math.max(0, series.length - 1));
  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, series.length - 1));
  const values = useMemo(
    () => series.map((point) => point[metric]).filter((value): value is number => value !== null),
    [metric, series],
  );
  const maxValue = Math.max(1, ...values);
  const points = series.flatMap((point, index) => point[metric] === null ? [] : [{
    index,
    value: point[metric] as number,
    x: xFor(index, series.length),
    y: BOTTOM - ((point[metric] as number) / maxValue) * (BOTTOM - TOP),
  }]);
  const path = points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const active = series[safeIndex];
  const activePoint = points.find((point) => point.index === safeIndex);
  const metricLabel = METRICS.find((item) => item.key === metric)?.label ?? metric;

  if (!series.length) {
    return <div className="daily-activity-empty">Daily evidence history is not available yet.</div>;
  }

  return (
    <div className="daily-activity">
      <div className="daily-activity-controls">
        <span>Daily additions</span>
        <div role="group" aria-label="Select daily activity metric">
          {METRICS.map((item) => (
            <button aria-pressed={metric === item.key} key={item.key} onClick={() => setMetric(item.key)} type="button">
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="daily-activity-plot">
        <svg
          aria-label={`${metricLabel} added per UTC day. Use left and right arrow keys to inspect dates.`}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              setActiveIndex((index) => Math.max(0, index - 1));
            }
            if (event.key === "ArrowRight") {
              event.preventDefault();
              setActiveIndex((index) => Math.min(series.length - 1, index + 1));
            }
          }}
          role="img"
          tabIndex={0}
          viewBox="0 0 800 226"
        >
          <g className="daily-activity-grid" aria-hidden="true">
            <path d={`M${LEFT} ${TOP}H${RIGHT}M${LEFT} ${(TOP + BOTTOM) / 2}H${RIGHT}M${LEFT} ${BOTTOM}H${RIGHT}`} />
            {series.map((point, index) => <path d={`M${xFor(index, series.length)} ${TOP}V${BOTTOM}`} key={point.date} />)}
          </g>
          <g className="daily-activity-axis" aria-hidden="true">
            <text textAnchor="end" x={LEFT - 9} y={TOP + 3}>{compact(maxValue)}</text>
            <text textAnchor="end" x={LEFT - 9} y={(TOP + BOTTOM) / 2 + 3}>{compact(maxValue / 2)}</text>
            <text textAnchor="end" x={LEFT - 9} y={BOTTOM + 3}>0</text>
            {series.map((point, index) => (
              index % 2 === 0 || index === series.length - 1
                ? <text key={point.date} textAnchor={index === 0 ? "start" : index === series.length - 1 ? "end" : "middle"} x={xFor(index, series.length)} y={204}>{shortDate(point.date)}</text>
                : null
            ))}
          </g>
          {activePoint ? <path className="daily-activity-cursor" d={`M${activePoint.x} ${TOP}V${BOTTOM}`} /> : null}
          <path className={`daily-activity-line metric-${metric}`} d={path} />
          <g className={`daily-activity-points metric-${metric}`}>
            {points.map((point) => <circle cx={point.x} cy={point.y} key={point.index} r={point.index === safeIndex ? 4 : 2.5} />)}
          </g>
          <g className="daily-activity-hit">
            {series.map((point, index) => (
              <rect
                aria-label={`Inspect ${longDate(point.date)}`}
                height={BOTTOM - TOP}
                key={point.date}
                onFocus={() => setActiveIndex(index)}
                onMouseEnter={() => setActiveIndex(index)}
                tabIndex={0}
                width={Math.max(30, (RIGHT - LEFT) / Math.max(1, series.length - 1))}
                x={xFor(index, series.length) - Math.max(30, (RIGHT - LEFT) / Math.max(1, series.length - 1)) / 2}
                y={TOP}
              />
            ))}
          </g>
        </svg>
        {active ? (
          <div className="daily-activity-tooltip" style={{ left: `${Math.min(91, Math.max(9, (xFor(safeIndex, series.length) / 800) * 100))}%` }}>
            <strong>{longDate(active.date)}</strong>
            <span><b>{metricLabel}</b><em>{nullable(active[metric])}</em></span>
            <small>{METRICS.filter((item) => item.key !== metric).map((item) => `${item.label} ${nullable(active[item.key])}`).join(" · ")}</small>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function xFor(index: number, count: number) {
  return LEFT + (index / Math.max(1, count - 1)) * (RIGHT - LEFT);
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
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: value < 10 ? 1 : 0, notation: value >= 1_000 ? "compact" : "standard" }).format(value);
}
function nullable(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("en-US").format(value);
}
