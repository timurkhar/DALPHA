"use client";

import Link from "next/link";

import { ResearchCardContent, ResearchEvidenceWindow, researchEntityLabel } from "@/components/research-card-content";
import { EntityAvatar } from "@/components/entity-avatar";
import { NotificationProceduralMark } from "@/components/procedural-mark";
import {
  ActionLink,
  EvidencePostFrame,
} from "@/components/product-ui/product-ui";
import {
  arrayValue,
  entityHref,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";
import { useBrowserTimeZone } from "@/lib/browser-time";
import { chainDisplayName } from "@/lib/chain-identity";
import { COGNITIVE_EVENT_VARIANTS } from "@/lib/cognitive-event-variants";

import styles from "./cognitive-event-post.module.css";

export function cognitiveEventType(item: JsonObject): string {
  const event = objectValue(item.event);
  return textValue(event.eventType, textValue(item.publicationType, "evidence_update"));
}

export function CognitiveEventPost({
  arrival,
  item,
}: {
  arrival?: "new" | null;
  item: JsonObject;
}) {
  const timeZone = useBrowserTimeZone();
  const event = objectValue(item.event);
  const entity = firstObject(event.entity, item.entity, item.object);
  const state = firstObject(event.state, item.state);
  const metrics = firstObject(event.metrics, item.metrics);
  const eventType = cognitiveEventType(item);

  if (eventType === "attention_rise") {
    return <AttentionRisePost arrival={arrival} item={item} />;
  }
  if (eventType === "independent_confirmation") {
    return <SourceConvergencePost arrival={arrival} item={item} />;
  }

  const research = event.contract === "cognitive_feed_release_v1";
  const currentState = textValue(state.current);
  const previousState = textValue(state.previous);
  const entityLabel = research ? researchEntityLabel(entity) : textValue(
    entity.label,
    textValue(entity.ticker) ? `$${textValue(entity.ticker).replace(/^\$/, "")}` : "Tracked evidence",
  );
  const publicSlug = textValue(item.publicSlug);
  const href = research && textValue(event.revisionRef)
    ? `/journal-brain/research-${encodeURIComponent(textValue(event.revisionRef))}`
    : publicSlug
    ? `/journal-brain/${encodeURIComponent(publicSlug)}`
    : internalHref(item.href) || entityHref(entity);
  const sourceUrl = externalHref(item.sourceUrl);
  const currentMultiple = numberValue(metrics.currentMultiple);
  const peakMultiple = numberValue(metrics.peakMultiple) ?? numberValue(metrics.milestone_multiple);
  const currentMarketCap = numberValue(metrics.currentMarketCapUsd);
  const peakMarketCap = numberValue(metrics.peakMarketCapUsd);
  const evidence = cognitiveEvidence(item, event);
  const confidence = numberValue(metrics.confidencePct) ?? numberValue(item.confidence);
  const measurement = objectValue(item.measurement);
  const handle = textValue(item.handle).replace(/^@/, "");
  const hasTransition = Boolean(previousState && currentState && previousState !== currentState);
  const transitionLabel = hasTransition
    ? `${humanize(previousState)} → ${humanize(currentState)}`
    : currentState
      ? humanize(currentState)
      : cognitiveEventTypeLabel(eventType);
  const markKind = eventType === "correction"
    ? "correction"
    : eventType === "outcome_milestone"
      ? "outcome"
      : "state";

  return (
    <EvidencePostFrame
      className={`${styles.card} ${styles.updateCard}`}
      data-arrival={arrival ?? undefined}
      data-post-anatomy="cognitive-update-v1"
      data-system-feed-card="cognitive-update"
    >
      <section className={styles.updateCopy}>
        <div className={styles.eventMeta}>
          <span><NotificationProceduralMark kind={markKind} /> {research ? "Research observation" : cognitiveEventTypeLabel(eventType)} · {entityLabel}{textValue(entity.chainRef) ? ` · ${chainDisplayName(textValue(entity.chainRef))}` : ""}</span>
          <time>{research ? "Published · " : ""}{formatTimestamp(textValue(research ? item.publishedAt : item.eventAt, textValue(item.publishedAt)), timeZone)}</time>
        </div>
        <h3>{textValue(item.title, research ? entityLabel : cognitiveEventTypeLabel(eventType))}</h3>
        {textValue(item.body, textValue(item.summary)) ? <p>{textValue(item.body, textValue(item.summary))}</p> : null}
        {research ? <ResearchCardContent event={event} hasLead={Boolean(textValue(item.title) || textValue(item.body, textValue(item.summary)))} /> : null}
        {research ? <ResearchEvidenceWindow window={objectValue(event.window)} timeZone={timeZone} /> : null}
      </section>
      <div className={styles.updateContext}>
        {event.contract === "cognitive_feed_release_v1" && event.reviewStatus === "not_manually_reviewed"
          ? <span className={styles.stateBadge}>Not manually reviewed</span> : null}
        {handle ? <Link href={`/accounts/${encodeURIComponent(handle)}`}>@{handle}</Link> : null}
        {currentState ? <span aria-label={`Episode state: ${transitionLabel}`} className={styles.stateBadge}>
          {hasTransition ? <>{humanize(previousState)} <span aria-hidden="true">→</span> </> : null}{humanize(currentState)}
        </span> : null}
        {evidence.independentSourceCount !== null ? <span>{formatCount(evidence.independentSourceCount)} independent sources</span> : null}
      </div>
      {Object.keys(measurement).length ? <dl className={styles.measurement} aria-label="Recorded measurement">
        {textValue(measurement.horizon) ? <div><dt>Window</dt><dd>{textValue(measurement.horizon)}</dd></div> : null}
        {textValue(measurement.callAt) ? <div><dt>Original call</dt><dd>{formatTimestamp(textValue(measurement.callAt), timeZone)}</dd></div> : null}
        {textValue(measurement.measuredAt) ? <div><dt>Market sample</dt><dd>{formatTimestamp(textValue(measurement.measuredAt), timeZone)}</dd></div> : null}
        {textValue(measurement.observedAt) ? <div><dt>Recorded</dt><dd>{formatTimestamp(textValue(measurement.observedAt), timeZone)}</dd></div> : null}
      </dl> : null}
      <footer className={styles.updateFooter} aria-label="Evidence update">
        <div className={styles.updateFacts}>
          {confidence !== null ? <span>{trimNumber(confidence > 1 ? confidence : confidence * 100)}% confidence</span> : null}
          {currentMultiple !== null ? <span>{formatMultiple(currentMultiple)} at measurement</span> : null}
          {peakMultiple !== null ? <span>{formatMultiple(peakMultiple)} peak</span> : null}
          {currentMarketCap !== null ? <span>{formatMarketCap(currentMarketCap)} now</span> : null}
          {peakMarketCap !== null ? <span>{formatMarketCap(peakMarketCap)} peak cap</span> : null}
        </div>
        {href || sourceUrl ? (
          <nav aria-label="Cognitive update actions" className={styles.updateActions}>
            {href ? <ActionLink href={href} provider="dossier">{publicSlug ? "Read revision" : textValue(entity.kind) === "narrative" ? "Open narrative" : "Open evidence"}</ActionLink> : null}
            {sourceUrl ? <ActionLink href={sourceUrl} kind="source" provider={providerForUrl(sourceUrl)}>Original source</ActionLink> : null}
          </nav>
        ) : null}
      </footer>
    </EvidencePostFrame>
  );
}

interface CognitiveSource {
  actorKey: string;
  handle: string;
  imageUrl: string | null;
  platform: string;
  sourceUrl: string | null;
}

interface CognitiveEvidence {
  independentSourceCount: number | null;
  mentionCount: number | null;
  newSourceCount: number | null;
  windowMinutes: number | null;
  sources: CognitiveSource[];
  recentMentions: CognitiveMention[];
  marketAtMentions: MarketAtMentions | null;
}

interface CognitiveMention extends CognitiveSource {
  eventAt: string;
  role: string;
  summary: string;
  mentionIndex: number | null;
  isFirstCall: boolean;
  mentionMarketCapUsd: number | null;
  inEvidenceWindow: boolean;
}

interface MarketAtMentions {
  firstUsd: number;
  latestUsd: number;
  changePct: number;
  sampleCount: number;
  scope: string;
}

const FIELD_COORDINATES = [
  { x: 92, y: 78 },
  { x: 330, y: 58 },
  { x: 92, y: 188 },
  { x: 330, y: 178 },
  { x: 210, y: 30 },
] as const;

export function AttentionRisePost({
  arrival,
  item,
}: {
  arrival?: "new" | null;
  item: JsonObject;
}) {
  const timeZone = useBrowserTimeZone();
  const event = objectValue(item.event);
  const entity = firstObject(event.entity, item.entity, item.object);
  const state = firstObject(event.state, item.state);
  const metrics = firstObject(event.metrics, item.metrics);
  const evidence = cognitiveEvidence(item, event);
  const currentState = textValue(state.current);
  const previousState = textValue(state.previous);
  const entityKind = textValue(entity.kind, "narrative");
  const entityLabel = textValue(
    entity.label,
    textValue(entity.ticker) ? `$${textValue(entity.ticker).replace(/^\$/, "")}` : "Tracked field",
  );
  const href = internalHref(item.href) || entityHref(entity);
  const sourceUrl = externalHref(item.sourceUrl);
  const attentionDelta = numberValue(metrics.attentionDeltaPp);
  const attentionShare = numberValue(metrics.attentionSharePct);
  const confidence = numberValue(metrics.confidencePct);
  const watchNext = textValue(item.watchNext, textValue(event.watchNext));
  const anatomyVariant = textValue(item.anatomyVariant).replaceAll("_", "-");
  const attentionShareLabel = attentionShare === null
    ? previousState && currentState && previousState !== currentState ? `${humanize(previousState)} → ${humanize(currentState)}` : "Recorded attention update"
    : anatomyVariant === "metric-led"
      ? `${trimNumber(attentionShare)}% of tracked ${entityKind} attention`
      : `${trimNumber(attentionShare)}% share`;
  const readoutMetrics = compactMetrics([
    { label: "Independent", value: formatCount(evidence.independentSourceCount) },
    { label: "Mentions", value: formatCount(evidence.mentionCount) },
    { label: "Window", value: formatWindow(evidence.windowMinutes) },
  ], 3);
  const eventTime = formatTimestamp(textValue(item.eventAt, textValue(item.publishedAt)), timeZone);

  return (
    <EvidencePostFrame
      className={`${styles.card} ${styles.attentionCard}`}
      data-arrival={arrival ?? undefined}
      data-post-anatomy="attention-rise-v1"
      data-variant={anatomyVariant || undefined}
    >
      <div className={styles.attentionBody}>
        <div className={styles.sourceField} aria-label="Independent sources around the tracked field">
          <svg aria-hidden="true" viewBox="0 0 420 250">
            <circle cx="210" cy="132" r="78" />
          </svg>
          {evidence.sources.slice(0, FIELD_COORDINATES.length).map((source, index) => (
            <SourcePortrait key={source.actorKey} slot={index} source={source} />
          ))}
          <div className={styles.fieldCore}>
            <span>{entityKind === "token" ? "TOKEN" : "NARRATIVE"}</span>
            <strong>{humanize(currentState) || "Observed"}</strong>
            <small>{confidence === null ? entityLabel : `${trimNumber(confidence)}% confidence`}</small>
          </div>
          {!evidence.sources.length ? (
            <small className={styles.sourceBoundary}>Source identities are not included in this public event.</small>
          ) : null}
        </div>

        <section className={styles.narrativeReadout}>
          <h3 className={styles.attentionTitle}>{textValue(item.title, `Attention changed around ${entityLabel}`)}</h3>
          {textValue(item.body, textValue(item.summary)) ? <p>{textValue(item.body, textValue(item.summary))}</p> : null}
          <div className={styles.attentionMeasureBand}>
            <div className={styles.movement} data-value={attentionDelta === null ? "state" : "delta"}>
              <small>{attentionDelta === null ? "Attention state" : "Attention movement"}</small>
              <strong>{attentionDelta === null ? humanize(currentState) || "Not provided" : formatPp(attentionDelta)}</strong>
              <span>{attentionShareLabel}</span>
            </div>
            {readoutMetrics.length ? <MetricGrid items={readoutMetrics} /> : null}
          </div>
          {watchNext ? <p className={styles.watchNext}><span>Watch next</span>{watchNext}</p> : null}
          <SourceLinks sources={evidence.sources} />
          <footer className={styles.attentionFooter}>
            <div className={styles.attentionMeta}>
              <div className={styles.contextTags}>
                {entityLabel ? <span>{entityLabel}</span> : null}
                {previousState && currentState && previousState !== currentState ? <span>{humanize(previousState)} → {humanize(currentState)}</span> : null}
              </div>
              <time>{eventTime}</time>
            </div>
            {href || sourceUrl ? (
              <nav aria-label="Narrative evidence actions" className={styles.actions}>
                {href ? <Link className={styles.plainAction} href={href}>Open narrative</Link> : null}
                {sourceUrl ? <a className={styles.plainAction} href={sourceUrl} rel="noreferrer" target="_blank">Source evidence</a> : null}
              </nav>
            ) : null}
          </footer>
        </section>
      </div>
    </EvidencePostFrame>
  );
}

export function SourceConvergencePost({
  arrival,
  item,
}: {
  arrival?: "new" | null;
  item: JsonObject;
}) {
  const timeZone = useBrowserTimeZone();
  const event = objectValue(item.event);
  const state = firstObject(event.state, item.state);
  const entity = firstObject(event.entity, item.entity, item.object);
  const evidencePayload = firstObject(event.evidence, item.evidence);
  const evidence = cognitiveEvidence(item, event);
  const href = internalHref(item.href) || entityHref(entity);
  const sourceUrl = externalHref(item.sourceUrl);
  const currentState = textValue(state.current);
  const sourceCount = evidence.independentSourceCount;
  const subjectKind = textValue(entity.kind) === "token" ? "exact asset" : "tracked subject";
  const entityKind = humanize(textValue(entity.kind, "evidence"));
  const entityLabel = textValue(
    entity.label,
    textValue(entity.ticker)
      ? `$${textValue(entity.ticker).replace(/^\$/, "")}`
      : textValue(entity.key, "Tracked object"),
  );
  const decisiveMentions = distinctSourceMentions(evidence.recentMentions, 2);
  const earlierMention = decisiveMentions.length > 1 ? decisiveMentions[0] : null;
  const latestMention = decisiveMentions.at(-1) ?? null;
  const repeatMentions = evidence.recentMentions.filter((mention) => mention.role === "reaffirmation");
  const latestHandle = latestMention?.handle ? `@${latestMention.handle}` : "The latest source";
  const earlierHandle = earlierMention?.handle ? `@${earlierMention.handle}` : "an earlier source";
  const addedIndependentSource = latestMention?.role === "independent_confirmation";
  const eventTime = formatTimestamp(textValue(item.eventAt, textValue(item.publishedAt)), timeZone);

  return (
    <EvidencePostFrame
      className={`${styles.card} ${styles.convergenceCard}`}
      data-arrival={arrival ?? undefined}
      data-post-anatomy="source-convergence-v1"
    >
      <div className={styles.convergenceMark} aria-hidden="true">
        <NotificationProceduralMark kind="convergence" />
      </div>
      <div className={styles.convergenceCopy}>
        <div className={styles.eventMeta}>
          <span>Independent source added</span>
          <time>{eventTime}</time>
        </div>
        <div className={styles.convergenceObject}><small>{entityKind}</small><strong>{entityLabel}</strong></div>
        <h3>{addedIndependentSource ? `${entityLabel} added another independent source` : `${entityLabel} entered multi-source attention`}</h3>
        {latestMention ? (
          <p>
            {earlierMention
              ? `${latestHandle} appeared after ${earlierHandle} around the same ${subjectKind}.`
              : `${latestHandle} added a qualified source observation.`}
            {` Independent arrival raises research priority; it does not prove agreement or market causation.`}
          </p>
        ) : (
          <p>Separate accounts referenced the same {subjectKind}. This raises research priority; it does not establish agreement or market causation.</p>
        )}
      </div>
      <div className={styles.convergenceEvidence}>
        {decisiveMentions.length ? (
          <SourceComparison mentions={decisiveMentions} sourceCount={sourceCount} timeZone={timeZone} />
        ) : <div><SourceCluster sources={evidence.sources} /><SourceLinks sources={evidence.sources} /></div>}
        {evidence.marketAtMentions ? <MarketAtMentionsReadout market={evidence.marketAtMentions} /> : null}
        <footer className={styles.convergenceFooter}>
          <ResearchEvidenceWindow
            window={{ start: evidencePayload.windowStart, end: evidencePayload.windowEnd }}
            timeZone={timeZone}
          />
          <div className={styles.convergenceFacts}>
            <SourceCluster sources={evidence.sources} />
            {sourceCount !== null ? <span>{formatCount(sourceCount)} independent sources</span> : null}
            {evidence.mentionCount !== null ? <span>{formatCount(evidence.mentionCount)} posts in window</span> : null}
            {repeatMentions.length ? <span>{formatCount(repeatMentions.length)} earlier {repeatMentions.length === 1 ? "repeat" : "repeats"}</span> : null}
            {currentState ? <span>{humanize(currentState)}</span> : null}
          </div>
          {href || sourceUrl ? (
            <nav aria-label="Convergence evidence actions" className={`${styles.actions} ${styles.convergenceActions}`}>
              {href ? <Link className={styles.plainAction} href={href}>Open evidence</Link> : null}
              {sourceUrl ? <a className={styles.plainAction} href={sourceUrl} rel="noreferrer" target="_blank">New source</a> : null}
            </nav>
          ) : null}
        </footer>
      </div>
    </EvidencePostFrame>
  );
}

function SourceComparison({
  mentions,
  sourceCount,
  timeZone,
}: {
  mentions: CognitiveMention[];
  sourceCount: number | null;
  timeZone: string;
}) {
  const scopeNote = sourceCount !== null && sourceCount > mentions.length
    ? `${mentions.length} recent source examples shown · ${sourceCount} independent sources in window.`
    : "Independent accounts; wording may differ.";
  return (
    <section className={styles.mentionTrail} aria-label="Independent source comparison">
      <header><strong>What the two sources actually posted</strong><small>{scopeNote}</small></header>
      <ol>
        {mentions.map((mention, index) => {
          const sourceHref = externalHref(mention.sourceUrl);
          const sourceName = mention.handle ? `@${mention.handle}` : humanize(mention.actorKey);
          return (
            <li key={`${mention.actorKey}:${mention.eventAt}:${mention.mentionIndex ?? 0}`} data-in-window={mention.inEvidenceWindow ? "true" : "false"}>
              <div className={styles.mentionMeta}>
                {sourceHref ? <a href={sourceHref} rel="noreferrer" target="_blank">{sourceName}</a> : <strong>{sourceName}</strong>}
                <span>{index === mentions.length - 1 && mention.role === "independent_confirmation" ? "New independent source" : "Earlier source"}</span>
                <time>{formatTimestamp(mention.eventAt, timeZone)}</time>
                {mention.mentionMarketCapUsd !== null ? <b>{formatMarketCap(mention.mentionMarketCapUsd)}</b> : null}
              </div>
              {mention.summary ? <p>{mention.summary}</p> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function MarketAtMentionsReadout({ market }: { market: MarketAtMentions }) {
  const sign = market.changePct > 0 ? "+" : "";
  return (
    <div className={styles.mentionMarket} data-direction={market.changePct < 0 ? "down" : market.changePct > 0 ? "up" : "flat"}>
      <small>At those source times</small>
      <strong>{formatMarketCap(market.firstUsd)} <span aria-hidden="true">→</span> {formatMarketCap(market.latestUsd)}</strong>
      <b>{sign}{trimNumber(market.changePct)}%</b>
      <span>{market.sampleCount} stored reads · not current price</span>
    </div>
  );
}

function distinctSourceMentions(mentions: CognitiveMention[], limit: number) {
  const selected: CognitiveMention[] = [];
  const seen = new Set<string>();
  for (let index = mentions.length - 1; index >= 0; index -= 1) {
    const mention = mentions[index];
    if (seen.has(mention.actorKey)) continue;
    seen.add(mention.actorKey);
    selected.push(mention);
    if (selected.length === limit) break;
  }
  return selected.reverse();
}

function SourceCluster({ sources }: { sources: CognitiveSource[] }) {
  if (!sources.length) {
    return (
      <div className={styles.sourceMark} aria-label="Independent confirmation">
        <NotificationProceduralMark kind="convergence" />
      </div>
    );
  }
  return (
    <div className={styles.avatarStack} aria-label={`${sources.length} public source identities`}>
      {sources.slice(0, 5).map((source) => (
        <EntityAvatar
          alt=""
          className={styles.stackAvatar}
          imageUrl={source.imageUrl}
          key={source.actorKey}
          label={sourceLabel(source)}
          seed={`cognitive-source:${source.actorKey}`}
          shape="circle"
        />
      ))}
    </div>
  );
}

function SourceLinks({ sources }: { sources: CognitiveSource[] }) {
  const linked = sources.filter((source) => source.sourceUrl);
  if (!linked.length) return null;
  return <nav aria-label="Source posts" className={styles.sourceLinks}>
    {linked.map((source, index) => <a key={`${source.actorKey}:${index}`} href={source.sourceUrl!} rel="noreferrer" target="_blank">
      {source.handle ? `@${source.handle.replace(/^@/, "")}` : `Source ${index + 1}`}
    </a>)}
  </nav>;
}

function SourcePortrait({ slot, source }: { slot: number; source: CognitiveSource }) {
  const portrait = (
    <>
      <EntityAvatar
        alt=""
        className={styles.fieldAvatar}
        imageUrl={source.imageUrl}
        label={sourceLabel(source)}
        seed={`cognitive-field:${source.actorKey}`}
        shape="circle"
      />
      <small>{source.handle ? `@${source.handle.replace(/^@/, "")}` : humanize(source.platform)}</small>
    </>
  );
  const className = `${styles.fieldSource} ${styles[`fieldSource${slot + 1}`]}`;
  return source.handle && source.platform === "x"
    ? <Link className={className} href={`/accounts/${encodeURIComponent(source.handle.replace(/^@/, ""))}`}>{portrait}</Link>
    : <span className={className}>{portrait}</span>;
}

function MetricGrid({
  className = "",
  items,
}: {
  className?: string;
  items: { label: string; value: string }[];
}) {
  return (
    <dl className={`${styles.metricGrid} ${className}`}>
      {items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
    </dl>
  );
}

function cognitiveEvidence(item: JsonObject, event: JsonObject): CognitiveEvidence {
  const evidence = firstObject(event.evidence, item.evidence);
  const episode = objectValue(item.episodeContext);
  const sources = arrayValue(evidence.sources).length
    ? arrayValue(evidence.sources)
    : arrayValue(episode.otherSources);
  const normalized = sources
    .map((value) => normalizeCognitiveSource(objectValue(value)))
    .filter((value): value is CognitiveSource => value !== null);
  const sourceUrl = externalHref(item.sourceUrl);
  const fallback = sourceUrl ? sourceFromUrl(sourceUrl) : null;
  if (fallback && !normalized.some((source) => source.actorKey === fallback.actorKey)) {
    normalized.push(fallback);
  }
  const recentMentions = arrayValue(evidence.recentMentions)
    .map((value) => normalizeCognitiveMention(objectValue(value)))
    .filter((value): value is CognitiveMention => value !== null)
    .slice(-4);
  const market = objectValue(evidence.marketAtMentions);
  const firstUsd = numberValue(market.firstUsd);
  const latestUsd = numberValue(market.latestUsd);
  const changePct = numberValue(market.changePct);
  const marketAtMentions = firstUsd !== null && latestUsd !== null && changePct !== null
    ? {
        firstUsd,
        latestUsd,
        changePct,
        sampleCount: numberValue(market.sampleCount) ?? recentMentions.filter((mention) => mention.mentionMarketCapUsd !== null).length,
        scope: textValue(market.scope, "recent_source_history"),
      }
    : null;
  return {
    independentSourceCount: numberValue(evidence.independentSourceCount)
      ?? numberValue(evidence.sourceCount)
      ?? numberValue(episode.independentActorCount),
    mentionCount: numberValue(evidence.mentionCount)
      ?? numberValue(evidence.mentions)
      ?? numberValue(episode.totalTouchCount),
    newSourceCount: numberValue(evidence.newSourceCount),
    windowMinutes: numberValue(evidence.windowMinutes),
    sources: normalized.slice(0, 5),
    recentMentions,
    marketAtMentions,
  };
}

function normalizeCognitiveMention(value: JsonObject): CognitiveMention | null {
  const source = normalizeCognitiveSource(value);
  const eventAt = textValue(value.eventAt);
  if (!source || !eventAt) return null;
  return {
    ...source,
    eventAt,
    role: textValue(value.role, "social_signal"),
    summary: textValue(value.summary),
    mentionIndex: numberValue(value.mentionIndex),
    isFirstCall: value.isFirstCall === true,
    mentionMarketCapUsd: numberValue(value.mentionMarketCapUsd),
    inEvidenceWindow: value.inEvidenceWindow === true,
  };
}

function normalizeCognitiveSource(value: JsonObject): CognitiveSource | null {
  const actorKey = textValue(value.actorKey, textValue(value.actor_key));
  const handle = textValue(value.handle, textValue(value.sourceAccount));
  const platform = textValue(value.platform, actorKey.split(":", 1)[0] || "source").toLowerCase();
  const sourceUrl = externalHref(value.sourceUrl);
  const resolvedActorKey = actorKey || (handle ? `${platform}:${handle.replace(/^@/, "")}` : sourceUrl || "");
  if (!resolvedActorKey) return null;
  return {
    actorKey: resolvedActorKey,
    handle: handle.replace(/^@/, ""),
    imageUrl: externalHref(value.imageUrl),
    platform,
    sourceUrl,
  };
}

function sourceFromUrl(value: string): CognitiveSource | null {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const handle = parsed.pathname.split("/").filter(Boolean)[0] || "";
    const platform = host === "t.me" || host === "telegram.me" ? "telegram" : "x";
    if (!handle) return null;
    return {
      actorKey: `${platform}:${handle.toLowerCase()}`,
      handle,
      imageUrl: null,
      platform,
      sourceUrl: value,
    };
  } catch {
    return null;
  }
}

function sourceLabel(source: CognitiveSource) {
  return (source.handle || source.actorKey.split(":").at(-1) || "S").slice(0, 2).toUpperCase();
}

function compactMetrics(
  items: { label: string; value: string | null }[],
  limit: number,
) {
  return items
    .filter((item): item is { label: string; value: string } => Boolean(item.value))
    .slice(0, limit);
}

function internalHref(value: unknown) {
  const href = textValue(value);
  return href.startsWith("/") && !href.startsWith("//") ? href : null;
}

function externalHref(value: unknown) {
  const href = textValue(value);
  return href.startsWith("https://") || href.startsWith("http://") ? href : null;
}

function providerForUrl(value: string) {
  return value.includes("t.me/") || value.includes("telegram.me/") ? "telegram" as const : "x" as const;
}

function formatCount(value: number | null) {
  return value === null ? null : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function formatWindow(value: number | null) {
  if (value === null) return null;
  if (value < 1) return "<1m";
  if (value < 60) return `${Math.round(value)}m`;
  if (value < 1_440) return `${trimNumber(value / 60)}h`;
  return `${trimNumber(value / 1_440)}d`;
}

function formatPp(value: number) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${trimNumber(value)} pp`;
}

function trimNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
}

export function cognitiveEventTypeLabel(value: string): string {
  const variant = COGNITIVE_EVENT_VARIANTS.find((item) => (
    (item.aliases as readonly string[]).includes(value)
  ));
  if (variant) return variant.label;
  if (value === "recap") return "Brain recap";
  return humanize(value);
}

function firstObject(...values: unknown[]): JsonObject {
  for (const value of values) {
    const candidate = objectValue(value);
    if (Object.keys(candidate).length) return candidate;
  }
  return {};
}

function cognitiveEventTone(value: string) {
  if (value === "correction") return "negative" as const;
  if (["independent_confirmation", "outcome_milestone"].includes(value)) return "positive" as const;
  if (["attention_rise", "brain_transition"].includes(value)) return "warning" as const;
  return "account" as const;
}

function stateTone(value: string) {
  const normalized = value.toLowerCase();
  if (["cooling", "faded", "contradicted", "invalidated"].includes(normalized)) return "negative" as const;
  if (["heating", "emerging", "accelerating", "confirmed", "extended"].includes(normalized)) return "positive" as const;
  return "neutral" as const;
}

function humanize(value: string) {
  return String(value || "narrative").replaceAll("_", " ").replaceAll("-", " ");
}

function formatTimestamp(value: string | null | undefined, timeZone: string) {
  if (!value) return "time not recorded";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
      }).format(parsed);
}

function formatMultiple(value: number): string {
  return `${value.toFixed(value >= 10 ? 1 : 2)}×`;
}

function formatMarketCap(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}
