import Link from "next/link";
import {
  arrayValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

type SignalChartPreset = "micro" | "compact";

type ParsedPoint = {
  at: string;
  timestamp: number;
  value: number;
};

type ParsedEvent = {
  key: string;
  at: string;
  timestamp: number;
  role: string;
  author: string;
  platform: string;
  value: number | null;
  sourceUrl: string;
};

export function SignalChartCard({
  value,
  preset = "micro",
}: {
  value: unknown;
  preset?: SignalChartPreset;
}) {
  const artifact = objectValue(value);
  if (textValue(artifact.contract) !== "signal_chart_artifact_v1") return null;
  const points = parsePoints(artifact.points);
  if (points.length < 2) return null;

  const selectedEventKey = textValue(artifact.selectedEventKey);
  const events = selectVisibleEvents(parseEvents(artifact.events), selectedEventKey);
  const selected = events.find((event) => event.key === selectedEventKey) ?? events[0];
  const outcome = objectValue(artifact.outcome);
  const ticker = textValue(artifact.ticker, "TOKEN");
  const mint = textValue(artifact.mint);
  const width = preset === "compact" ? 720 : 420;
  const height = preset === "compact" ? 168 : 94;
  const padding = preset === "compact"
    ? { left: 18, right: 18, top: 20, bottom: 22 }
    : { left: 8, right: 8, top: 10, bottom: 12 };
  const geometry = chartGeometry(points, width, height, padding);

  return (
    <div className={`signal-chart signal-chart-${preset}`}>
      <div className="signal-chart-head">
        <div>
          <span>DALPHA SIGNAL CURVE</span>
          <strong>{selected?.author || "Observed source"} · ${ticker}</strong>
        </div>
        <div className="signal-chart-outcome">
          <span>NOW {formatMultiple(numberValue(outcome.currentMultiple))}</span>
          <span>PEAK {formatMultiple(numberValue(outcome.peakMultiple))}</span>
        </div>
      </div>
      <svg
        aria-label={`${ticker} normalized market curve around ${selected?.author || "the selected signal"}`}
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        <line
          className="signal-chart-baseline"
          x1={padding.left}
          x2={width - padding.right}
          y1={geometry.y(1)}
          y2={geometry.y(1)}
        />
        <path className="signal-chart-area" d={`${geometry.areaPath} Z`} />
        <path className="signal-chart-line" d={geometry.linePath} />
        {events.map((event) => {
          const point = nearestPoint(points, event.timestamp);
          const x = geometry.x(point.timestamp);
          const y = geometry.y(point.value);
          return (
            <g className={`signal-chart-marker marker-${event.platform}`} key={event.key}>
              <line x1={x} x2={x} y1={padding.top} y2={height - padding.bottom} />
              <circle cx={x} cy={y} r={preset === "compact" ? 5 : 3.5} />
              <title>{`${event.author} · ${humanize(event.role)} · ${formatClock(event.at)} · ${formatMultiple(event.value)}`}</title>
            </g>
          );
        })}
      </svg>
      <div className="signal-chart-events">
        {events.map((event) => (
          event.sourceUrl
            ? (
              <a href={event.sourceUrl} key={event.key} rel="noreferrer" target="_blank">
                <i className={`event-dot marker-${event.platform}`} />
                <span>{event.author}</span>
                <small>{shortRole(event.role)} · {formatClock(event.at)}</small>
              </a>
            )
            : (
              <span key={event.key}>
                <i className={`event-dot marker-${event.platform}`} />
                <span>{event.author}</span>
                <small>{shortRole(event.role)} · {formatClock(event.at)}</small>
              </span>
            )
        ))}
      </div>
      {preset === "compact" && mint ? (
        <div className="signal-chart-foot">
          <span>1.00× = selected signal baseline · {textValue(outcome.coverage, "unknown")} coverage</span>
          <Link className="link-pill" href={`/tokens/${encodeURIComponent(mint)}`}>Open token evidence</Link>
        </div>
      ) : null}
    </div>
  );
}

function parsePoints(value: unknown): ParsedPoint[] {
  return arrayValue(value)
    .map((row) => {
      const at = textValue(row.at);
      const timestamp = Date.parse(at);
      const pointValue = numberValue(row.value);
      return at && Number.isFinite(timestamp) && pointValue !== null && pointValue > 0
        ? { at, timestamp, value: pointValue }
        : null;
    })
    .filter((point): point is ParsedPoint => point !== null)
    .sort((left, right) => left.timestamp - right.timestamp);
}

function parseEvents(value: unknown): ParsedEvent[] {
  return arrayValue(value)
    .map((row) => {
      const key = textValue(row.eventKey);
      const at = textValue(row.at);
      const timestamp = Date.parse(at);
      if (!key || !at || !Number.isFinite(timestamp)) return null;
      return {
        key,
        at,
        timestamp,
        role: textValue(row.role, "signal"),
        author: textValue(row.displayHandle, "DALPHA"),
        platform: textValue(row.platform, "mixed"),
        value: numberValue(row.value),
        sourceUrl: safeSourceUrl(row),
      };
    })
    .filter((event): event is ParsedEvent => event !== null)
    .sort((left, right) => left.timestamp - right.timestamp);
}

function selectVisibleEvents(events: ParsedEvent[], selectedKey: string): ParsedEvent[] {
  if (!events.length) return [];
  const selected = events.find((event) => event.key === selectedKey) ?? events[0];
  const confirmation = events.find((event) =>
    event.key !== selected.key && event.role === "independent_confirmation"
  );
  const transition = [...events].reverse().find((event) =>
    event.platform === "dalpha" || [
      "state_upgrade",
      "outcome_milestone",
      "invalidation",
      "correction_or_deletion",
    ].includes(event.role)
  );
  const unique = new Map<string, ParsedEvent>();
  [selected, confirmation, transition].forEach((event) => {
    if (event) unique.set(event.key, event);
  });
  return [...unique.values()].slice(0, 3);
}

function chartGeometry(
  points: ParsedPoint[],
  width: number,
  height: number,
  padding: { left: number; right: number; top: number; bottom: number },
) {
  const minX = points[0].timestamp;
  const maxX = points[points.length - 1].timestamp;
  const values = points.map((point) => point.value);
  const rawMinY = Math.min(...values, 1);
  const rawMaxY = Math.max(...values, 1);
  const yMargin = Math.max(0.04, (rawMaxY - rawMinY) * 0.12);
  const minY = Math.max(0, rawMinY - yMargin);
  const maxY = rawMaxY + yMargin;
  const x = (timestamp: number) =>
    padding.left + ((timestamp - minX) / Math.max(1, maxX - minX)) * (width - padding.left - padding.right);
  const y = (value: number) =>
    padding.top + (1 - ((value - minY) / Math.max(0.000001, maxY - minY))) * (height - padding.top - padding.bottom);
  const linePath = points.map((point, index) =>
    `${index ? "L" : "M"} ${x(point.timestamp).toFixed(2)} ${y(point.value).toFixed(2)}`
  ).join(" ");
  const floor = height - padding.bottom;
  const areaPath = `${linePath} L ${x(maxX).toFixed(2)} ${floor} L ${x(minX).toFixed(2)} ${floor}`;
  return { x, y, linePath, areaPath };
}

function nearestPoint(points: ParsedPoint[], timestamp: number): ParsedPoint {
  return points.reduce((nearest, point) =>
    Math.abs(point.timestamp - timestamp) < Math.abs(nearest.timestamp - timestamp)
      ? point
      : nearest
  );
}

function safeSourceUrl(row: JsonObject): string {
  const value = textValue(row.sourceUrl);
  return /^https:\/\/(x\.com|twitter\.com|t\.me)\//i.test(value) ? value : "";
}

function formatMultiple(value: number | null) {
  return value === null ? "—" : `${value.toFixed(value >= 10 ? 1 : 2)}×`;
}

function formatClock(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "unknown time"
    : new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(date);
}

function shortRole(value: string) {
  if (value === "first_actionable") return "first touch";
  if (value === "independent_confirmation") return "confirmed";
  if (value === "outcome_milestone") return "outcome";
  if (value === "state_upgrade") return "Brain transition";
  return humanize(value);
}

function humanize(value: string) {
  return value.replaceAll("_", " ");
}
