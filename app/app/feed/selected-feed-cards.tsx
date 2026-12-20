"use client";

import { EntityAvatar } from "@/components/entity-avatar";
import { tokenHrefForChain } from "@/lib/chain-identity";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import { useBrowserTimeZone } from "@/lib/browser-time";

import styles from "./selected-feed-cards.module.css";

// The other selected cards moved to feed-event-cards.tsx (2026-09-28 redesign);
// the Attention spark card stays here unchanged.

function eventTime(value: unknown, timeZone: string) {
  const raw = textValue(value);
  const parsed = new Date(raw);
  if (!raw || Number.isNaN(parsed.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone,
  }).format(parsed);
}

function multiple(value: unknown) {
  const amount = numberValue(value);
  return amount === null ? "not measured" : `${amount.toFixed(2)}x`;
}

export function AttentionSparkPost({ item }: { item: JsonObject }) {
  const timeZone = useBrowserTimeZone();
  const spark = objectValue(item.attentionSpark);
  const subject = objectValue(item.object);
  const metrics = objectValue(spark.metrics);
  const label = textValue(item.title);
  const authors = numberValue(spark.independentAuthors);
  const sources = arrayValue(objectValue(item.evidence).sources)
    .filter((source, index, all) => {
      const handle = textValue(source.handle).replace(/^@/, "").toLowerCase();
      return handle && all.findIndex((other) => textValue(other.handle).replace(/^@/, "").toLowerCase() === handle) === index;
    })
    .slice(0, 5);
  if (!label || authors === null || authors < 2) return null;
  const gauges = [
    ["Independence · 15m", "independence_ratio_15m"],
    ["Copied roots · 15m", "copy_ratio_15m"],
    ["New claims · 15m", "novel_claim_ratio_15m"],
    ["New actors · 15m", "new_actor_velocity_15m"],
  ] as const;
  return <article className={styles.selectedWide} data-anatomy="attention_spark">
    <aside className={styles.selectedSide}>
      <EntityAvatar className={styles.selectedPortrait} imageUrl={textValue(subject.imageUrl)} label={textValue(subject.label, label)} seed={textValue(subject.key)} shape="square" />
      {["token", "asset"].includes(textValue(subject.kind)) && textValue(subject.address, textValue(subject.key)) && textValue(subject.chainRef)
        ? <a className={styles.selectedSubject} href={tokenHrefForChain(textValue(subject.chainRef), textValue(subject.address, textValue(subject.key)))}>{textValue(subject.label, label)}</a>
        : <strong className={styles.selectedSubject}>{textValue(subject.label, label)}</strong>}
      <span className={styles.selectedQuiet}>{textValue(subject.kind, "subject")}</span>
      {sources.length ? <div aria-label="Linked source accounts" className={styles.sparkSources}>
        {sources.map((source) => {
          const handle = textValue(source.handle).replace(/^@/, "");
          return <a aria-label={`@${handle}`} href={`/accounts/${encodeURIComponent(handle)}`} key={handle} title={`@${handle}`}>
            <EntityAvatar className={styles.sparkSourceAvatar} imageUrl={textValue(source.imageUrl) || null} label={handle.slice(0, 2).toUpperCase()} seed={`account:${handle}`} shape="circle" />
          </a>;
        })}
      </div> : null}
      <span className={styles.selectedQuiet}>{authors} linked source accounts</span>
    </aside>
    <div className={styles.selectedBody}>
      <header className={styles.selectedHead}><span className={styles.eyebrow}>Attention spark</span><time className={styles.stamp} dateTime={textValue(item.eventAt)}>{eventTime(item.eventAt, timeZone)}</time></header>
      <p className={styles.selectedLead}>{textValue(item.summary)}</p>
      {numberValue(spark.accelerationRatio) !== null ? <p className={styles.selectedQuiet}>Measured pace: {multiple(spark.accelerationRatio)} against the 90-minute baseline, from {numberValue(spark.recentObservationCount)} recent observations.</p> : null}
      <div className={styles.selectedMetrics}>
        {gauges.map(([title, key]) => {
          const metric = objectValue(metrics[key]);
          const value = textValue(metric.status) === "complete" ? numberValue(metric.value) : null;
          const shown = value === null ? "not measured" : key === "new_actor_velocity_15m" ? `${value.toFixed(2)}/min` : `${Math.round(value * 100)}%`;
          return <div key={key}><span>{title}</span><strong>{shown}</strong></div>;
        })}
      </div>
    </div>
  </article>;
}
