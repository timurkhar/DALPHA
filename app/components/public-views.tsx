import Link from "next/link";
import type { ReactNode } from "react";
import { SignalChartCard } from "@/components/signal-chart-card";
import {
  arrayValue,
  entityHref,
  formatValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
  type PublicCollection,
} from "@/lib/contracts";

export function PageHeader({
  eyebrow,
  title,
  description,
  meta,
}: {
  eyebrow: string;
  title: string;
  description: string;
  meta?: ReactNode;
}) {
  return (
    <header className="page-header">
      <span>{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
      {meta ? <div className="page-meta">{meta}</div> : null}
    </header>
  );
}

export function StateStrip({
  availability,
  coverage,
  freshness,
  dataAsOf,
}: {
  availability?: string;
  coverage?: string;
  freshness?: string;
  dataAsOf?: unknown;
}) {
  const projectionState = availability || "unavailable";
  const freshnessState = freshness || "unknown";
  const coverageState = projectionState === "unavailable" ? "unavailable" : coverage || "unknown";
  return (
    <div className="state-strip">
      <span>Data <strong>{projectionState.toUpperCase()}</strong></span>
      <span><i className={`state-dot state-${coverageState}`} /> COVERAGE <strong>{coverageState.toUpperCase()}</strong></span>
      <span>FRESHNESS <strong>{freshnessState.toUpperCase()}</strong></span>
      <span>DATA AS OF <strong>{formatClock(dataAsOf)}</strong></span>
    </div>
  );
}

export function CollectionView({
  payload,
  empty,
  signalPreset = "micro",
}: {
  payload: PublicCollection | null;
  empty: string;
  signalPreset?: "micro" | "compact";
}) {
  const items = payload?.items ?? [];
  const state = objectValue(payload?.state);
  return (
    <>
      <StateStrip
        availability={payload?.availability}
        coverage={textValue(state.coverage)}
        freshness={textValue(state.freshness)}
        dataAsOf={payload?.dataAsOf}
      />
      {items.length ? (
        <div className="evidence-list">
          {items.map((item, index) => (
            <EvidenceCard
              item={item}
              key={itemKey(item, index)}
              signalPreset={signalPreset}
            />
          ))}
        </div>
      ) : <EmptyState>{empty}</EmptyState>}
    </>
  );
}

export function EvidenceCard({
  item,
  signalPreset = "micro",
}: {
  item: JsonObject;
  signalPreset?: "micro" | "compact";
}) {
  const title = textValue(item.title)
    || textValue(item.displayName)
    || (textValue(item.handle) ? `@${textValue(item.handle)}` : "")
    || textValue(item.entityKey)
    || "Published evidence";
  const summary = textValue(item.summary)
    || textValue(item.state)
    || textValue(item.role)
    || "";
  const publishedAt = item.publishedAt ?? item.dataAsOf ?? item.eventAt;
  const href = entityHref(item.object)
    || (textValue(item.handle) ? `/accounts/${encodeURIComponent(textValue(item.handle))}` : null);
  const hrefLabel = entityActionLabel(textValue(objectValue(item.object).kind), textValue(item.handle));
  const avatarUrl = textValue(item.authorImageUrl)
    || textValue(item.profileImageUrl)
    || textValue(item.imageUrl);
  const sourceUrl = textValue(item.sourceUrl);
  const invalidationRule = textValue(item.invalidationRule);
  const version = numberValue(item.version);
  const calledMarketCap = numberValue(item.calledMarketCapUsd);
  const peakMarketCap = numberValue(item.peakMarketCapUsd);
  const currentMarketCap = numberValue(item.currentMarketCapUsd);
  const peakMultiple = numberValue(item.peakMultiple);
  const currentMultiple = numberValue(item.currentMultiple);
  const hasMeasuredOutcome = [calledMarketCap, peakMarketCap, currentMarketCap, peakMultiple, currentMultiple]
    .some((value) => value !== null);
  return (
    <article className="evidence-card" data-public-evidence-card="true">
      <div className="evidence-identity">
        <EntityAvatar label={title} url={avatarUrl} />
        <span className="evidence-index">{textValue(item.horizon, "PUBLIC")}</span>
      </div>
      <div>
        <div className="evidence-title">
          <h3>{title}</h3>
          {numberValue(item.confidence) !== null
            ? <span>{Math.round((numberValue(item.confidence) ?? 0) * 100)}% confidence</span>
            : null}
        </div>
        <p>{summary}</p>
        {hasMeasuredOutcome ? (
          <div className="measured-outcome" aria-label="Measured call outcome">
            <div><span>CALL</span><strong>{formatMarketCap(calledMarketCap)}</strong><small>recorded market cap</small></div>
            <div><span>PEAK</span><strong>{formatMarketCap(peakMarketCap)}</strong><small>{formatMultiple(peakMultiple)} after call</small></div>
            <div><span>NOW</span><strong>{formatMarketCap(currentMarketCap)}</strong><small>{formatMultiple(currentMultiple)} from call</small></div>
          </div>
        ) : null}
        <SignalChartCard value={item.signalChart} preset={signalPreset} />
        <div className="evidence-meta">
          <span>{formatClock(publishedAt)}</span>
          {version !== null ? <span>version {formatValue(version)}</span> : null}
          {numberValue(item.sourceRank) !== null ? <span>source rank #{formatValue(item.sourceRank)}</span> : null}
          {numberValue(item.eligibleCalls) !== null ? <span>{formatValue(item.eligibleCalls)} eligible calls</span> : null}
          {numberValue(item.momentum) !== null ? <span>{formatValue(item.momentum)} momentum</span> : null}
        </div>
        {invalidationRule ? (
          <div aria-label="Agent conclusion audit" className="agent-signal-audit">
            <span>Invalidation rule</span>
            <p>{invalidationRule}</p>
          </div>
        ) : null}
      </div>
      {href || sourceUrl ? (
        <div className="evidence-actions">
          {sourceUrl ? <a className="text-link" href={sourceUrl} rel="noreferrer" target="_blank">Source post</a> : null}
          {href ? <Link className="text-link" href={href}>{hrefLabel}</Link> : null}
        </div>
      ) : null}
    </article>
  );
}

function EntityAvatar({ label, url }: { label: string; url?: string }) {
  const initials = label.replace(/^[@$]/, "").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "W";
  return (
    <span aria-label={`${label} identity`} className="entity-avatar" data-avatar={url ? "provider" : "fallback"}>
      {url ? <img alt="" height={38} loading="lazy" referrerPolicy="no-referrer" src={url} width={38} /> : initials}
    </span>
  );
}

export function MetricGrid({ columns = 4, metrics }: { columns?: 4 | 6; metrics: Array<[string, unknown, string]> }) {
  return (
    <div className={`metric-grid metric-grid-${columns}`}>
      {metrics.map(([label, value, note]) => (
        <article key={label}>
          <span>{label}</span>
          <strong>{formatValue(value)}</strong>
          <p>{note}</p>
        </article>
      ))}
    </div>
  );
}

export function KeyValueGrid({ value, omit = [] }: { value: unknown; omit?: string[] }) {
  const row = objectValue(value);
  const entries = Object.entries(row).filter(([key, item]) => !omit.includes(key) && isScalar(item));
  if (!entries.length) return <EmptyState>No published measurements are available for this section.</EmptyState>;
  return (
    <div className="key-value-grid">
      {entries.map(([key, item]) => (
        <div key={key}><span>{humanize(key)}</span><strong>{formatValue(item)}</strong></div>
      ))}
    </div>
  );
}

export function TokenBoard({ payload }: { payload: JsonObject | null }) {
  const rows = arrayValue(payload?.rows);
  return (
    <>
      <StateStrip
        availability={payload ? "available" : "unavailable"}
        coverage={rows.length ? "populated" : "empty"}
        freshness={textValue(objectValue(payload?.state).freshness, textValue(payload?.freshness, "unknown"))}
        dataAsOf={payload?.dataAsOf}
      />
      {rows.length ? (
        <div className="token-table" role="table">
          <div className="token-table-head" role="row">
            <span>Rank</span><span>Token</span><span>Movement</span><span>Volume</span><span>PVP</span>
          </div>
          {rows.map((row, index) => {
            const mint = textValue(row.mint);
            const ticker = textValue(row.ticker) || textValue(row.symbol) || "TOKEN";
            return (
              <Link className="token-row" href={`/tokens/${encodeURIComponent(mint)}`} key={mint || index}>
                <strong>#{formatValue(row.rank ?? index + 1)}</strong>
                <span><b>${ticker}</b><small>{shorten(mint)}</small></span>
                <span>{formatValue(row.movement ?? row.priceChangePct ?? row.changePct)}</span>
                <span>{formatValue(row.volume ?? row.volumeUsd ?? row.totalVolume)}</span>
                <span>{formatValue(row.pvp ?? row.pvpState ?? row.groupRole)}</span>
              </Link>
            );
          })}
        </div>
      ) : <EmptyState>Live Tokens projection is unavailable. Opening this page did not start upstream enrichment.</EmptyState>}
    </>
  );
}

export function Section({
  title,
  note,
  eyebrow = "PUBLIC EVIDENCE",
  children,
}: {
  title: string;
  note?: string;
  eyebrow?: string | null;
  children: ReactNode;
}) {
  return (
    <section className="content-section">
      <header>{eyebrow ? <span>{eyebrow}</span> : null}<h2>{title}</h2>{note ? <p>{note}</p> : null}</header>
      {children}
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty-state"><strong>NO PUBLISHED DATA</strong><p>{children}</p></div>;
}

export function PublishedSignals({ value }: { value: unknown }) {
  const items = arrayValue(value);
  return items.length
    ? <div className="evidence-list">{items.map((item, index) => <EvidenceCard item={item} key={itemKey(item, index)} />)}</div>
    : <EmptyState>No public-eligible signal has been published for this entity.</EmptyState>;
}

export function AgentConclusions({
  availability = "available",
  dataAsOf,
  empty = "No analysis published yet.",
  title = "Published agent conclusions",
  value,
}: {
  availability?: string;
  dataAsOf?: unknown;
  empty?: string;
  /** Retained for callers while conclusion freshness moves to publication time. */
  freshness?: string;
  title?: string;
  value: unknown;
}) {
  const items = arrayValue(value);
  const projectionAvailable = availability !== "unavailable";
  const coverage = projectionAvailable ? (items.length ? "published" : "empty") : "unavailable";
  const latestPublishedAt = latestEvidenceTime(items);
  const outputAsOf = items.length ? latestPublishedAt ?? dataAsOf : null;
  return (
    <section className="content-section agent-output-section" data-agent-output-state={coverage}>
      <header className="agent-output-header">
        <div>
          <h2>{title}</h2>
        </div>
        <div className="agent-output-status" data-state={coverage}>
          <span>{coverage === "published" ? "Published" : coverage === "empty" ? "No reviewed conclusion" : "Temporarily unavailable"}</span>
          <strong>{coverage === "published" ? `${items.length} ${items.length === 1 ? "version" : "versions"}` : coverage === "empty" ? "Nothing published yet" : "Read unavailable"}</strong>
          {outputAsOf ? <time>Updated {formatClock(outputAsOf)}</time> : null}
        </div>
      </header>
      {projectionAvailable && items.length ? <PublishedSignals value={items} /> : projectionAvailable ? (
        <p className="agent-output-empty-note">{empty}</p>
      ) : (
        <EmptyState>Agent conclusions are temporarily unavailable. This state is not interpreted as an empty research history.</EmptyState>
      )}
    </section>
  );
}

function itemKey(item: JsonObject, index: number) {
  return textValue(item.insightId) || textValue(item.sourceUrl) || textValue(item.entityKey) || textValue(item.handle) || String(index);
}

function entityActionLabel(kind: string, handle: string) {
  if (handle || kind === "account") return "Open account";
  if (kind === "ticker") return "Open ticker";
  if (kind === "narrative") return "Open narrative";
  if (kind === "wallet") return "Open wallet";
  if (kind === "asset" || kind === "token") return "Open token";
  return "Open entity";
}

function latestEvidenceTime(items: JsonObject[]): unknown {
  let latestValue: unknown = null;
  let latestTimestamp = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const value = item.publishedAt ?? item.dataAsOf ?? item.eventAt;
    const timestamp = typeof value === "number" ? value : Date.parse(String(value ?? ""));
    if (Number.isFinite(timestamp) && timestamp > latestTimestamp) {
      latestTimestamp = timestamp;
      latestValue = value;
    }
  }
  return latestValue;
}

function formatClock(value: unknown) {
  if (value === null || value === undefined || value === "") return "Unavailable";
  const date = new Date(typeof value === "number" ? value : String(value));
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date);
}

function shorten(value: string) {
  return value.length > 18 ? `${value.slice(0, 7)}…${value.slice(-6)}` : value;
}

function formatMarketCap(value: number | null) {
  if (value === null) return "Unavailable";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: value >= 1_000 ? "compact" : "standard",
    maximumFractionDigits: value >= 1_000 ? 1 : 0,
  }).format(value);
}

function formatMultiple(value: number | null) {
  return value === null ? "unavailable" : `${value.toFixed(value >= 10 ? 1 : 2)}×`;
}

function humanize(value: string) {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ").toUpperCase();
}

function isScalar(value: unknown) {
  return value === null || ["string", "number", "boolean"].includes(typeof value);
}
