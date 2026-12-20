import Link from "next/link";

import { ResearchCardContent, ResearchEvidenceWindow, researchEntityLabel } from "@/components/research-card-content";
import { ProviderMark } from "@/components/product-ui/product-ui";
import { NotificationProceduralMark, type NotificationMarkKind } from "@/components/procedural-mark";
import {
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";
import { providerForExternalUrl } from "@/lib/provider-destinations";
import { chainDisplayName } from "@/lib/chain-identity";

import styles from "./notifications.module.css";

export function NotificationCard({ item }: { item: JsonObject }) {
  const entity = objectValue(item.entity);
  const event = objectValue(item.event);
  const research = event.contract === "cognitive_feed_release_v1";
  const deterministic = item.origin === "deterministic";
  const measurement = objectValue(item.measurement);
  const priceMeasurement = measurement.metric === "price_usd";
  const handle = textValue(item.sourceHandle).replace(/^@/, "");
  const chain = textValue(entity.chainRef);
  const state = objectValue(event.state);
  const metrics = objectValue(event.metrics);
  const outcome = objectValue(item.outcome);
  const type = textValue(item.publicationType, "evidence_update");
  const href = research && textValue(event.revisionRef)
    ? `/journal-brain/research-${encodeURIComponent(textValue(event.revisionRef))}`
    : safeInternalHref(item.href);
  const sourceUrl = safeExternalHref(item.sourceUrl);
  const ticker = textValue(entity.ticker).replace(/^\$/, "");
  const mint = textValue(entity.mint);
  const entityLabel = research ? researchEntityLabel(entity) : ticker
    ? `$${ticker}`
    : textValue(entity.label, research ? "Research" : mint ? shortAddress(mint) : entityKindLabel(entity.kind));
  const current = priceMeasurement ? numberValue(measurement.currentMultiple)
    : deterministic ? null : numberValue(outcome.currentMultiple) ?? numberValue(metrics.currentMultiple);
  const peak = numberValue(outcome.peakMultiple) ?? numberValue(metrics.peakMultiple);
  const previousState = textValue(state.previous);
  const currentState = textValue(state.current);
  const title = textValue(item.title, research ? entityLabel : "Evidence update");
  const body = textValue(item.body);
  const tone = notificationTone(type, current);
  const eventTime = item.eventAt ?? item.publishedAt;

  return (
    <article
      className={styles.card}
      data-priority={textValue(item.priority, "normal")}
      data-tone={tone}
      data-origin={deterministic ? "deterministic" : "research"}
    >
      <span className={styles.cardIcon}><NotificationProceduralMark kind={notificationMarkKind(type)} /></span>
      <div className={styles.cardContent}>
        <div className={styles.cardMeta}>
          {research && event.reviewStatus === "not_manually_reviewed" ? <span className={styles.type}>Not manually reviewed</span> : null}
          <span className={styles.type}>{research ? "Research update" : formatType(type)}</span>
          {entityLabel ? <span className={styles.kind}>{entityLabel}</span> : null}
          {chain ? <span className={styles.kind}>{chainDisplayName(chain)}</span> : null}
          {currentState ? <span className={styles.state}>{formatState(previousState, currentState)}</span> : null}
        </div>
        <h2>{href ? <Link href={href}>{title}</Link> : title}</h2>
        {body ? <p>{body}</p> : null}
        {handle ? <div className={styles.sourceAuthor}>Source · {sourceUrl
          ? <a href={sourceUrl} rel="noreferrer" target="_blank">@{handle}</a>
          : <span>@{handle}</span>}</div> : null}
        {research ? <ResearchCardContent event={event} hasLead={Boolean(textValue(item.title) || body)} /> : null}
        {research ? <ResearchEvidenceWindow window={objectValue(event.window)} /> : null}
        {current !== null || peak !== null || mint ? (
          <div className={styles.cardFacts}>
            {current !== null ? <span>{priceMeasurement ? "Price vs call" : "Current"} <strong data-tone={multipleTone(current)}>{formatMultiple(current, priceMeasurement)}</strong></span> : null}
            {peak !== null ? <span>Peak <strong data-tone={multipleTone(peak)}>{formatMultiple(peak)}</strong></span> : null}
            {mint ? <code title={mint}>{shortAddress(mint)}</code> : null}
          </div>
        ) : null}
      </div>
      <footer className={styles.cardActions}>
        <div className={styles.eventClocks}>
          {deterministic ? <>
            <EventClock label="Call" value={measurement.callAt ?? item.callAt} />
            {priceMeasurement ? <EventClock label="Measured" value={measurement.measuredAt} /> : null}
            {type !== "first_touch" ? <EventClock label="Event" value={item.eventAt} /> : null}
          </> : <EventClock label={research ? "Published" : "Observed"} value={research ? item.publishedAt : eventTime} />}
        </div>
        <div className={styles.cardActionLinks}>
          {sourceUrl ? (
            <a aria-label="Open original source" href={sourceUrl} rel="noreferrer" target="_blank">
              <ProviderMark provider={providerForExternalUrl(sourceUrl)} /> Source
            </a>
          ) : null}
          {href ? <Link className={styles.primaryAction} href={href}>Open evidence</Link> : null}
        </div>
      </footer>
    </article>
  );
}

function EventClock({ label, value }: { label: string; value: unknown }) {
  return <time dateTime={textValue(value) || undefined} title={formatTime(value)}>
    <small>{label}</small><span>{clockTime(value)}</span>
  </time>;
}

function notificationMarkKind(type: string): NotificationMarkKind {
  if (type === "alpha_story") return "story";
  if (type === "correction") return "correction";
  if (type === "independent_confirmation") return "convergence";
  if (type === "attention_rise") return "attention";
  if (type === "outcome_milestone") return "outcome";
  if (type === "brain_transition") return "state";
  return "signal";
}

function notificationTone(type: string, current: number | null): "accent" | "positive" | "warning" | "negative" {
  if (type === "correction") return "negative";
  if (type === "outcome_milestone" && current !== null && current < 1) return "negative";
  if (type === "independent_confirmation" || type === "outcome_milestone" || type === "alpha_story" || (current ?? 0) > 1) return "positive";
  if (type === "attention_rise") return "warning";
  return "accent";
}

function formatType(value: string): string {
  const labels: Record<string, string> = {
    first_touch: "First call",
    independent_confirmation: "Confirmation",
    attention_rise: "Attention rise",
    brain_transition: "State change",
    outcome_milestone: "Outcome",
    correction: "Correction",
    alpha_story: "Confirmed thread",
  };
  return labels[value] ?? value.replaceAll("_", " ");
}

function entityKindLabel(value: unknown): string {
  const kind = textValue(value);
  if (kind === "narrative") return "Narrative";
  if (kind === "alpha_story") return "Alpha Thread";
  if (kind === "token") return "Exact asset";
  return "";
}

function formatState(previous: string, current: string): string {
  const format = (value: string) => value.replaceAll("_", " ").toUpperCase();
  return previous && previous !== current ? `${format(previous)} → ${format(current)}` : format(current);
}

function formatTime(value: unknown): string {
  const date = new Date(textValue(value));
  if (Number.isNaN(date.valueOf())) return "not measured";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(date) + " UTC";
}

function clockTime(value: unknown): string {
  const date = new Date(textValue(value));
  if (Number.isNaN(date.valueOf())) return "Time unavailable";
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(date) + " UTC";
}

function formatMultiple(value: number, measuredPrice = false): string {
  return `${value.toFixed(measuredPrice ? 3 : value >= 10 ? 1 : 2)}×`;
}

function multipleTone(value: number): "positive" | "negative" | "neutral" {
  if (value === 1) return "neutral";
  return value > 1 ? "positive" : "negative";
}

function shortAddress(value: string): string {
  return value.length > 20 ? `${value.slice(0, 7)}…${value.slice(-5)}` : value;
}

function safeInternalHref(value: unknown): string | null {
  const href = textValue(value);
  return href.startsWith("/") && !href.startsWith("//") ? href : null;
}

function safeExternalHref(value: unknown): string | null {
  const href = textValue(value);
  return href.startsWith("https://") ? href : null;
}
