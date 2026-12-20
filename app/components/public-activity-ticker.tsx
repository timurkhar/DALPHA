"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  entityHref,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

import styles from "./public-activity-ticker.module.css";

const POLL_INTERVAL_MS = 30_000;
const MAX_TICKER_ITEMS = 8;

type TickerState = "checking" | "live" | "empty" | "unavailable";

export function PublicActivityTicker() {
  const [items, setItems] = useState<JsonObject[]>([]);
  const [paused, setPaused] = useState(false);
  const [state, setState] = useState<TickerState>("checking");

  useEffect(() => {
    let disposed = false;

    async function refresh() {
      if (document.visibilityState === "hidden") return;
      try {
        const response = await fetch("/api/live/hot-motion", { cache: "no-store" });
        if (!response.ok || disposed) {
          if (!disposed) setState((current) => current === "live" ? current : "unavailable");
          return;
        }
        const payload = await response.json() as { items?: JsonObject[] };
        const next = normalizeTickerItems(payload.items);
        if (disposed) return;

        setItems(next);
        setState(next.length ? "live" : "empty");
      } catch {
        if (!disposed) setState((current) => current === "live" ? current : "unavailable");
      }
    }

    void refresh();
    const interval = window.setInterval(() => void refresh(), POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <section
      aria-label="Hot Motion token attention"
      className={styles.root}
      data-paused={paused ? "true" : "false"}
      data-state={state}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
      onFocusCapture={() => setPaused(true)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <span aria-hidden="true" className={styles.channel}>
        <i /> HOT MOTION
      </span>
      <span className={styles.viewport}>
        {items.length ? (
          <span className={styles.track}>
            <span className={styles.group}>{items.map((item) => <TickerItem item={item} key={tickerKey(item)} />)}</span>
            <span aria-hidden="true" className={styles.group}>{items.map((item) => <TickerItem item={item} key={`copy:${tickerKey(item)}`} />)}</span>
          </span>
        ) : (
          <span className={styles.idle}>{idleLabel(state)}</span>
        )}
      </span>
    </section>
  );
}

function TickerItem({ item }: { item: JsonObject }) {
  const object = objectValue(item.object);
  const ticker = textValue(item.ticker, textValue(item.title, "TOKEN")).replace(/^\$/, "");
  const attentionShare = numberValue(item.attentionShare);
  const state = textValue(item.state).replaceAll("_", " ");
  const href = entityHref(object) ?? `/hot-motion?focus=${encodeURIComponent(ticker)}`;

  return (
    <Link className={styles.item} href={href} title={`Open $${ticker} in Hot Motion`}>
      <strong>${ticker}</strong>
      <span>{attentionShare === null ? "—" : `${formatNumber(attentionShare)}%`}</span>
      {state ? <em>{state}</em> : null}
    </Link>
  );
}

function normalizeTickerItems(value: unknown): JsonObject[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value
    .filter((item): item is JsonObject => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    .filter(isTokenMotion)
    .sort((left, right) => (numberValue(right.attentionShare) ?? 0) - (numberValue(left.attentionShare) ?? 0))
    .filter((item) => {
      const key = tickerKey(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_TICKER_ITEMS);
}

function isTokenMotion(item: JsonObject): boolean {
  const object = objectValue(item.object);
  return textValue(object.kind) === "token" && Boolean(textValue(object.key));
}

function tickerKey(item: JsonObject | undefined): string {
  if (!item) return "";
  return textValue(item.entityKey) || textValue(objectValue(item.object).key) || textValue(item.ticker);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

function idleLabel(state: TickerState): string {
  if (state === "checking") return "Loading token attention";
  if (state === "empty") return "No confirmed token motion yet";
  return "Hot Motion temporarily unavailable";
}
