import Link from "next/link";

import { numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import { NotificationProceduralMark, type NotificationMarkKind } from "@/components/procedural-mark";

import styles from "./notifications.module.css";

export function NotificationActivityStrip({ item }: { item: JsonObject }) {
  const anatomy = textValue(item.anatomyKind);
  const variant = textValue(item.anatomyVariant);
  const object = objectValue(item.object);
  const transition = objectValue(item.stateTransition);
  const context = objectValue(item.episodeContext);
  const ticker = textValue(item.ticker).replace(/^\$/, "");
  const label = activityLabel(anatomy, variant, numberValue(context.actorTouchOrdinal));
  const title = activityTitle(item, anatomy, ticker);
  const href = activityHref(item, object);
  const state = formatTransition(textValue(transition.previous), textValue(transition.current));
  const eventAt = textValue(item.eventAt, textValue(item.publishedAt));

  return (
    <article className={styles.activityStrip} data-tone={activityTone(anatomy, variant)}>
      <span className={styles.activityIcon}><NotificationProceduralMark kind={activityMarkKind(anatomy)} live /></span>
      <div className={styles.activityCopy}>
        <div className={styles.activityMeta}>
          <strong>{label}</strong>
          {ticker ? <span>${ticker}</span> : null}
          {state ? <span>{state}</span> : null}
        </div>
        <p>{title}</p>
      </div>
      <time dateTime={eventAt} title={formatTime(eventAt)}>{relativeTime(eventAt)}</time>
      {href ? <Link aria-label={`Open evidence for ${title}`} href={href}>Open</Link> : null}
    </article>
  );
}

export function isNotificationActivity(item: JsonObject): boolean {
  return ["social_signal", "source_convergence", "attention_field", "cognitive_update"]
    .includes(textValue(item.anatomyKind));
}

function activityLabel(anatomy: string, variant: string, ordinal: number | null): string {
  if (anatomy === "social_signal") {
    if (ordinal === 1) return "First touch";
    return variant === "follow_up" || (ordinal ?? 0) > 1 ? "Follow-up" : "New mention";
  }
  if (anatomy === "source_convergence") return "Attention forming";
  if (anatomy === "attention_field") return variant === "accelerating" ? "Attention rising" : "Attention shift";
  return "Signal state";
}

function activityTitle(item: JsonObject, anatomy: string, ticker: string): string {
  const explicit = textValue(item.title, textValue(item.summary));
  if (explicit) return compact(explicit);
  const handle = textValue(item.handle).replace(/^@/, "");
  if (anatomy === "social_signal" && handle && ticker) return `@${handle} mentioned $${ticker}`;
  if (anatomy === "social_signal" && handle) return `New observation from @${handle}`;
  return "New evidence entered the public signal stream";
}

function activityHref(item: JsonObject, object: JsonObject): string | null {
  const explicit = safeInternalHref(item.href);
  if (explicit) return explicit;
  const mint = textValue(item.mint);
  if (mint) return `/tokens/${encodeURIComponent(mint)}`;
  const kind = textValue(object.kind);
  const key = textValue(object.key);
  if (kind === "narrative" && key) return `/narratives/${encodeURIComponent(key)}`;
  return null;
}

function activityMarkKind(anatomy: string): NotificationMarkKind {
  if (anatomy === "source_convergence") return "convergence";
  if (anatomy === "attention_field") return "attention";
  if (anatomy === "cognitive_update") return "state";
  return "signal";
}

function activityTone(anatomy: string, variant: string): "accent" | "positive" | "warning" {
  if (anatomy === "source_convergence" || anatomy === "cognitive_update") return "positive";
  if (anatomy === "attention_field" || variant === "accelerating") return "warning";
  return "accent";
}

function formatTransition(previous: string, current: string): string {
  const clean = (value: string) => value.replaceAll("_", " ").toUpperCase();
  if (!current) return "";
  return previous && previous !== current ? `${clean(previous)} → ${clean(current)}` : clean(current);
}

function relativeTime(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "Now";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Observed time unavailable";
  return `Observed ${new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC",
  }).format(date)} UTC`;
}

function compact(value: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > 150 ? `${clean.slice(0, 147).trimEnd()}…` : clean;
}

function safeInternalHref(value: unknown): string | null {
  const href = textValue(value);
  return href.startsWith("/") && !href.startsWith("//") ? href : null;
}
