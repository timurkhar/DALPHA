import Link from "next/link";
import { numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import { chainDisplayName } from "@/lib/chain-identity";
import styles from "./social-radar.module.css";

export function RadarCard({ active, topic, period = 120 }: { active: boolean; topic: JsonObject; period?: number }) {
  const measures = objectValue(topic.measurements);
  const acceleration = numberValue(objectValue(measures.acceleration).value);
  return <Link className={styles.card + (active ? " " + styles.cardActive : "")}
    aria-current={active ? "true" : undefined}
    href={`/social-radar?period=${period}&focus=${encodeURIComponent(textValue(topic.snapshotKey))}`}>
    <div className={styles.cardTopline}><span>{textValue(topic.entityType).replaceAll("_", " ")}</span>
      <strong>{acceleration === null ? "Pace not measured" : `5-minute pace ${acceleration.toFixed(2)}×`}</strong></div>
    <h2 className={styles.researchTitle}>{textValue(topic.title)}</h2>
    <p className={styles.researchSummary}>{textValue(topic.summary)}</p>
    <div className={styles.watchPreview}><span>Independent source groups</span><p>{numberValue(topic.independentGroups) ?? "Not measured"}</p></div>
    <footer><span>{metricText(objectValue(measures.velocity), "rate")}</span><time dateTime={textValue(topic.eventAt)}>Measured {radarTime(topic.eventAt)}</time></footer>
  </Link>;
}

export function AttentionDetails({ topic }: { topic: JsonObject }) {
  const measures = objectValue(topic.measurements);
  const window = objectValue(topic.window);
  return <div className={styles.researchDetails}>
    {[
      ["velocity", "Observation speed", "rate"],
      ["independence", "Independent groups / accounts", "percent"],
      ["actorOverlap", "Accounts also present in the previous window", "percent"],
      ["novelClaims", "New claims", "percent"],
      ["acceleration", "Change in pace · 5 minutes vs 90-minute background", "multiple"],
    ].map(([key, label, format]) => <section key={key}><h3>{label}</h3><p>{metricText(objectValue(measures[key]), format)}</p></section>)}
    <p className={styles.researchTime}>Measured {radarPeriod(numberValue(window.minutes) ?? 30)} interval<br />{radarTime(window.start)} — {radarTime(window.end)}</p>
  </div>;
}

export function ConvergenceCard({ topic }: { topic: JsonObject }) {
  const entity = objectValue(topic.entity);
  const window = objectValue(topic.window);
  const sources = Array.isArray(topic.sources) ? topic.sources.map(objectValue) : [];
  return <article className={styles.card}>
    <div className={styles.cardTopline}><span>{chainDisplayName(textValue(entity.chainRef))}</span><strong>{numberValue(topic.independentSources)} independent accounts</strong></div>
    <h2 className={styles.researchTitle}>{textValue(topic.title)}</h2>
    <p className={styles.researchSummary}>Mentioned the same subject in this {radarPeriod(numberValue(window.minutes) ?? 30)} window.</p>
    <div className={styles.evidenceList}>{sources.map((source) => {
      const url = textValue(source.sourceUrl);
      return url.startsWith("https://") ? <a key={url} href={url} target="_blank" rel="noreferrer"><strong>@{textValue(source.handle).replace(/^@/, "")}</strong><span>Original post</span></a> : null;
    })}</div>
    <footer><span>{radarTime(window.start)} — {radarTime(window.end)}</span></footer>
  </article>;
}

export function metricText(metric: JsonObject, format: string): string {
  const value = numberValue(metric.value);
  if (value === null || metric.status === "missing") return "Not measured";
  const result = format === "percent" ? `${(value * 100).toFixed(0)}%` : format === "multiple" ? `${value.toFixed(2)}×` : `${value.toFixed(2)} observations/min`;
  return result + (metric.status === "partial" ? " · partial coverage" : "");
}

export function radarPeriod(minutes: number): string {
  return minutes >= 60 && minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;
}

export function radarAge(value: unknown, now = Date.now()): string {
  const observed = new Date(textValue(value)).valueOf();
  if (!Number.isFinite(observed)) return "age unavailable";
  const minutes = Math.max(0, Math.floor((now - observed) / 60_000));
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
}

export function radarTime(value: unknown): string {
  const date = new Date(textValue(value));
  return Number.isNaN(date.valueOf()) ? "Time unavailable" : new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
  }).format(date) + " UTC";
}
