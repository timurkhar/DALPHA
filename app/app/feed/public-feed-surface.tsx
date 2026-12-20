"use client";

import { BroadcastIcon, CoinsIcon } from "@phosphor-icons/react";

import { NotificationProceduralMark } from "@/components/procedural-mark";
import { SurfaceModeTabButton, SurfaceModeTabs } from "@/components/surface-mode-tabs";
import {
  MeasuredSignalCard,
  PlainSocialPostCard,
} from "@/components/product-ui/measured-signal-card";
import {
  ActionLink,
  EvidenceFeed,
  EvidencePost,
  StateMessage,
} from "@/components/product-ui/product-ui";
import {
  measuredSignalFromPublicItem,
  type MeasuredSignal,
} from "@/lib/measured-signals";
import {
  arrayValue,
  entityHref,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";
import { useBrowserTimeZone } from "@/lib/browser-time";

import styles from "./public-feed.module.css";
import { CognitiveEventPost } from "./cognitive-event-post";
import { FeedEventCard, hasFeedEventCard } from "./feed-event-cards";
import { AttentionSparkPost } from "./selected-feed-cards";

/** Anatomies drawn by the event cards; token research joins them when eligible. */
const EVENT_CARD_ANATOMIES = new Set(["attention_growth", "state_ladder", "coin_thread", "caller_receipts", "first_calls_digest"]);

export interface PublicFeedTweet {
  id: string;
  handle: string;
  author_name: string | null;
  author_image_url: string | null;
  created_at: string | null;
  fetched_at: string | null;
  text: string;
  interaction_type: string | null;
  like_count: number;
  reply_count: number;
  retweet_count: number;
  quote_count: number;
  view_count: number | null;
  tickers: string[];
  mentions: string[];
  hashtags: string[];
  media_count: number;
}

export interface PublicFeedNarrative {
  narrative_key: string;
  status: string;
  arc_stage: string;
  heat_score: number;
  confidence: number;
  summary: string;
}

interface PublicFeedGeometry {
  called_market_cap_usd?: number | null;
  called_market_cap_sol?: number | null;
  current_market_cap_usd?: number | null;
  current_market_cap_sol?: number | null;
  peak_market_cap_usd?: number | null;
  peak_market_cap_sol?: number | null;
  current_multiple?: number | null;
  peak_multiple?: number | null;
  market_at?: string | null;
  source?: string | null;
}

interface PublicFeedTouch {
  touch_key: string;
  canonical_actor_key: string;
  platform: string;
  touch_role: string;
  thesis_text?: string | null;
  source_url?: string | null;
  event_time: string;
  actor_display_name?: string | null;
  actor_image_url?: string | null;
}

export interface PublicFeedEpisode {
  episode_key: string;
  episode_kind: "exact_asset" | "narrative";
  subject_key: string;
  mint?: string | null;
  ticker?: string | null;
  display_name?: string | null;
  current_state?: string | null;
  state_changed_at?: string | null;
  current_thesis?: {
    headline?: string;
    thesis?: string;
    why_now?: string | null;
    next_trigger?: string | null;
  } | null;
  touches: PublicFeedTouch[];
  geometry: PublicFeedGeometry;
}

export interface PublicFeedEpisodePayload {
  available: boolean;
  count?: number;
  episodes: PublicFeedEpisode[];
}

type FeedItem =
  | { id: string; kind: "token"; timestamp: string | null; value: PublicFeedEpisode }
  | { id: string; kind: "narrative"; timestamp: string | null; value: PublicFeedNarrative }
  | { id: string; kind: "social"; timestamp: string | null; value: PublicFeedTweet }
  | { id: string; kind: "published"; timestamp: string | null; value: JsonObject };

const CALL_EVENT_KINDS = new Set(["call_detected", "measured_call", "follow_up_call"]);
const NARRATIVE_EVENT_KINDS = new Set(["source_convergence", "narrative_transition", "alpha_thread"]);

interface PublicFeedProfile {
  name: string | null;
  imageUrl: string | null;
}

export function PublicFeedSurface({
  apiOnline,
  episodes,
  generatedAt,
  narratives,
  newItemKeys = [],
  onLoadOlder,
  onScopeChange,
  published = [],
  scope = "all",
  stats = {},
  tweets,
  loadingOlder = false,
}: {
  apiOnline: boolean;
  episodes: PublicFeedEpisode[];
  generatedAt: string;
  narratives: PublicFeedNarrative[];
  newItemKeys?: string[];
  onLoadOlder?: () => void;
  onScopeChange?: (scope: "all" | "dalpha") => void;
  published?: JsonObject[];
  scope?: "all" | "dalpha";
  stats?: JsonObject;
  tweets: PublicFeedTweet[];
  loadingOlder?: boolean;
}) {
  const timeZone = useBrowserTimeZone();
  const newItemSet = new Set(newItemKeys);
  const exactAssets = episodes.filter((episode) => episode.episode_kind === "exact_asset" && episode.touches.length).slice(0, 12);
  const narrativeRows = uniqueNarratives(narratives).slice(0, 6);
  const socialRows = tweets.filter(isRenderableSocialPost).slice(0, 24);
  const profileByHandle = new Map<string, PublicFeedProfile>();
  for (const tweet of tweets) {
    const handle = normalizeHandle(tweet.handle);
    const current = profileByHandle.get(handle);
    if (!current || (!current.imageUrl && tweet.author_image_url)) {
      profileByHandle.set(handle, { name: tweet.author_name, imageUrl: tweet.author_image_url });
    }
  }
  const items: FeedItem[] = [
    ...exactAssets.map((value): FeedItem => ({ id: `token:${value.episode_key}`, kind: "token", timestamp: value.state_changed_at || value.touches[0]?.event_time || null, value })),
    ...narrativeRows.map((value): FeedItem => ({ id: `narrative:${value.narrative_key}`, kind: "narrative", timestamp: generatedAt || null, value })),
    ...socialRows.map((value): FeedItem => ({ id: `social:${value.id}`, kind: "social", timestamp: value.created_at || value.fetched_at, value })),
    ...published.filter((value) => !["source_convergence", "attention_field", "cognitive_update"].includes(textValue(value.anatomyKind))).map((value, index): FeedItem => ({
      id: `published:${publicFeedItemKey(value) || index}`,
      kind: "published",
      timestamp: textValue(value.publishedAt) || null,
      value,
    })),
  ].sort((left, right) => timestampScore(right.timestamp) - timestampScore(left.timestamp));
  const byAnatomy = objectValue(stats.byAnatomy);
  const projectedTotal = numberValue(stats.total);
  const compositionCells = [
    ["Calls", "calls and results", ["social_signal", "caller_receipts", "first_calls_digest"]],
    ["Attention", "new sources and linked coins", ["attention_growth", "coin_thread", "attention_spark"]],
    ["What changed", "project context and state shifts", ["state_ladder", "alpha_thread", "published_research"]],
  ] as const;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.intro}>
          <div className={styles.titleRow}>
            <span aria-hidden="true" className={styles.liveSensor} data-online={apiOnline}><i /><i /><i /></span>
            <h1>Feed</h1>
          </div>
          <p>Posts, calls, market attention and research in one feed.</p>
          <div className={styles.readState}>
            <span data-state={apiOnline ? "available" : "offline"}>{apiOnline ? "Feed current" : "Feed temporarily unavailable"}</span>
            <span title={apiOnline ? formatTimestamp(generatedAt, timeZone) : undefined}>Updated {apiOnline ? relativeTimestamp(generatedAt) : "unavailable"}</span>
            <span>{projectedTotal === null ? items.length : formatCompact(projectedTotal)} stored items · {numberValue(stats.last24h) ?? 0} new in 24h</span>
          </div>
        </div>
        <dl className={styles.summary} aria-label="Feed composition">
          {compositionCells.map(([label, note, anatomies]) => (
            <FeedSummaryCell
              key={label}
              label={label}
              note={note}
              value={formatCompositionCount(byAnatomy, anatomies)}
            />
          ))}
        </dl>
        <SurfaceModeTabs ariaLabel="Feed scope" className={styles.scopeTabs}>
          <SurfaceModeTabButton
            active={scope === "all"}
            icon={<BroadcastIcon aria-hidden="true" size={17} />}
            label="All posts"
            note="all updates"
            onClick={() => onScopeChange?.("all")}
          />
          <SurfaceModeTabButton
            active={scope === "dalpha"}
            icon={<CoinsIcon aria-hidden="true" size={17} />}
            label="DALPHA Rewards"
            note="active reward program"
            onClick={() => onScopeChange?.("dalpha")}
          />
        </SurfaceModeTabs>
      </header>

      {items.length ? (
        <section className={styles.stream} aria-label="DALPHA public signal feed">
          <EvidenceFeed layout="wide">
            {items.map((item) => item.kind === "token"
              ? <TokenPost episode={item.value} key={item.id} profile={profileByHandle.get(normalizeHandle(item.value.touches[0]?.canonical_actor_key || ""))} />
              : item.kind === "narrative"
                ? <NarrativePost generatedAt={generatedAt} key={item.id} narrative={item.value} />
                : item.kind === "social"
                  ? <SocialPost key={item.id} tweet={item.value} />
                  : <PublishedPost
                      arrival={newItemSet.has(publicFeedItemKey(item.value)) ? "new" : null}
                      item={item.value}
                      key={item.id}
                    />)}
          </EvidenceFeed>
          {onLoadOlder ? (
            <div className={styles.paginationRail}>
              <button disabled={loadingOlder} onClick={onLoadOlder} type="button">
                {loadingOlder ? "Loading…" : "Load more"}
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <StateMessage
          body={scope === "dalpha"
            ? "Posts appear here after exact DALPHA token verification and the normal evidence projection."
            : "DALPHA does not replace missing evidence with demo cards. New items appear after a qualified token, social, or narrative event."}
          title={scope === "dalpha" ? "No verified DALPHA posts yet" : "No qualified feed items yet"}
          tone={apiOnline ? "neutral" : "warning"}
        />
      )}
    </main>
  );
}

function FeedSummaryCell({ label, note, value }: { label: string; note: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>;
}

function formatCompositionCount(byAnatomy: JsonObject, anatomies: readonly string[]) {
  const values = anatomies.map((anatomy) => numberValue(byAnatomy[anatomy]));
  if (values.every((value) => value === null)) return "—";
  return formatCompact(values.reduce<number>((total, value) => total + (value ?? 0), 0));
}

export function PublishedPost({ arrival, item }: { arrival?: "new" | null; item: JsonObject }) {
  const anatomy = textValue(item.anatomyKind);
  if (EVENT_CARD_ANATOMIES.has(anatomy)) return <FeedEventCard arrival={arrival} item={item} />;
  if (anatomy === "attention_spark") return <AttentionSparkPost item={item} />;
  if (["source_convergence", "attention_field", "cognitive_update"].includes(anatomy)) return null;
  if (anatomy === "published_research") {
    // Token research uses the event card; account research keeps its evidence post.
    return hasFeedEventCard(item)
      ? <FeedEventCard arrival={arrival} item={item} />
      : <PublishedResearchPost arrival={arrival} item={item} />;
  }
  if (textValue(item.streamKind) === "cognitive_event" || textValue(item.publicationType)) {
    return <CognitiveEventPost arrival={arrival} item={item} />;
  }
  const feedKind = textValue(item.feedKind);
  if (feedKind === "alpha_thread") {
    return <AlphaThreadPost item={item} />;
  }
  const measured = textValue(item.outcomeStatus) === "evaluated"
    || [item.calledMarketCapUsd, item.peakMarketCapUsd, item.currentMarketCapUsd]
      .some((value) => numberValue(value) !== null);
  const signalLifecycle = ["pending", "evaluated", "unavailable"].includes(
    textValue(item.outcomeStatus),
  );
  // Explicit backend classification is authoritative. The legacy field check
  // remains only for mixed-version rolling deploys.
  const measuredSignal = isCallEventKind(feedKind) || (!feedKind && (measured || signalLifecycle))
    ? measuredSignalFromPublicItem(item)
    : null;
  if (measuredSignal) {
    return <MeasuredSignalCard arrival={arrival} mobileLayout="compact" signal={measuredSignal} />;
  }
  return <PublishedResearchPost arrival={arrival} item={item} />;
}

export function PublishedResearchPost({
  arrival,
  item,
}: {
  arrival?: "new" | null;
  item: JsonObject;
}) {
  const timeZone = useBrowserTimeZone();
  const feedKind = textValue(item.feedKind);
  const object = objectValue(item.object);
  const objectKind = textValue(object.kind);
  const handle = textValue(item.handle);
  const title = textValue(item.title, textValue(item.displayName, "Published evidence"));
  const publicSlug = textValue(item.publicSlug);
  const href = publicSlug
    ? `/journal-brain/${encodeURIComponent(publicSlug)}`
    : entityHref(object);
  const sourceUrl = textValue(item.sourceUrl);
  const kind = isNarrativeEventKind(feedKind) || objectKind === "narrative"
    ? "narrative"
    : objectKind === "project"
      ? "project"
      : objectKind === "token"
        ? "token"
        : "confirmation";
  if (handle) return (
    <EvidencePost
      actions={<>
        {href ? <ActionLink href={href} provider="dossier">Open dossier</ActionLink> : null}
        {sourceUrl ? <ActionLink href={sourceUrl} kind="source" provider="x">Source post</ActionLink> : null}
      </>}
      arrival={arrival}
      author={handle || "dalpha"}
      authorVisual={!handle ? <NotificationProceduralMark kind="narrative" /> : undefined}
      authorHref={handle ? `/accounts/${encodeURIComponent(handle)}` : undefined}
      authorImageUrl={textValue(item.profileImageUrl) || textValue(item.authorImageUrl)}
      authorName={textValue(item.displayName, handle ? `@${handle}` : "DALPHA Brain")}
      authorPlatform={handle ? "X / Twitter" : "Published research"}
      authorTitle={handle ? undefined : "DALPHA Brain"}
      badges={[
        { label: textValue(item.horizon, "published"), tone: "neutral" },
        { label: "Source attached", tone: "account" },
        ...(numberValue(item.sourceRank) !== null
          ? [{ label: `source #${numberValue(item.sourceRank)}`, tone: "account" as const }]
          : []),
      ]}
      engagement={textValue(item.horizon, "public evidence")}
      headline={title}
      kind={kind}
      sourceLabel={handle ? "X · measured source" : "DALPHA · published research"}
      timestamp={formatTimestamp(textValue(item.publishedAt), timeZone)}
    >
      <p>{textValue(item.summary, "No summary was included with this publication.")}</p>
    </EvidencePost>
  );

  const confidence = numberValue(item.confidence);
  const confidencePct = confidence === null ? null : Math.round((confidence > 1 ? confidence / 100 : confidence) * 100);
  const invalidationRule = textValue(item.invalidationRule);
  const evidencePillars = (Array.isArray(item.evidencePillars) ? item.evidencePillars : [])
    .map((value) => typeof value === "string" ? value : textValue(objectValue(value).label))
    .filter(Boolean)
    .slice(0, 4);
  const objectLabel = textValue(object.label, "Research finding");
  const sources = arrayValue(item.sources).map(objectValue).filter((source) => /^https?:\/\//i.test(textValue(source.sourceUrl))).slice(0, 5);
  const anatomyVariant = textValue(item.anatomyVariant).replaceAll("_", "-");

  return (
    <article
      className={styles.researchCard}
      data-arrival={arrival ?? undefined}
      data-system-feed-card="published-research"
      data-variant={anatomyVariant || undefined}
    >
      <section className={styles.researchCopy}>
        <div className={styles.researchMeta}>
          <span><NotificationProceduralMark kind="narrative" /> Published research · {objectLabel}</span>
          <time>{formatTimestamp(textValue(item.publishedAt), timeZone)}</time>
        </div>
        <h3>{title}</h3>
        <p>{textValue(item.summary, "No summary was included with this publication.")}</p>
        {evidencePillars.length ? (
          <div className={styles.researchPillars} aria-label="Evidence pillars">
            {evidencePillars.map((pillar) => <span key={pillar}><i />{pillar}</span>)}
          </div>
        ) : null}
        {invalidationRule ? <p className={styles.researchBoundary}><small>What would change this</small>{invalidationRule}</p> : null}
      </section>
      <footer className={styles.researchFooter}>
        <div className={styles.researchPosture}>
          <small>Published finding</small>
          {confidencePct !== null ? <strong>{confidencePct}% confidence</strong> : null}
          {textValue(item.horizon) ? <span>{textValue(item.horizon)} evidence window</span> : null}
          {confidencePct !== null ? <progress aria-label="Research confidence" max={100} value={confidencePct} /> : null}
        </div>
        {href || sourceUrl || sources.length ? (
          <nav aria-label="Published research actions" className={styles.researchActions}>
            {href ? <ActionLink href={href} provider="dossier">{publicSlug ? "Read research" : "Open narrative"}</ActionLink> : null}
            {sourceUrl ? <ActionLink href={sourceUrl} kind="source" provider="x">Source post</ActionLink> : null}
            {sources.map((source, index) => <ActionLink key={`${textValue(source.sourceUrl)}:${index}`} href={textValue(source.sourceUrl)} kind="source">Source {index + 1}</ActionLink>)}
          </nav>
        ) : null}
      </footer>
    </article>
  );
}

function isCallEventKind(value: string) {
  return CALL_EVENT_KINDS.has(value);
}

function isNarrativeEventKind(value: string) {
  return NARRATIVE_EVENT_KINDS.has(value);
}

function feedEventKind(item: JsonObject) {
  const explicit = textValue(item.feedKind);
  if (explicit) return explicit;

  // Rolling-deploy compatibility for payloads produced before the event
  // contract. New backends always provide feedKind explicitly.
  if (item.storyId || item.alphaStory) return "alpha_thread";
  if (textValue(objectValue(item.object).kind) === "narrative") return "narrative_transition";
  if (
    ["pending", "evaluated", "unavailable"].includes(textValue(item.outcomeStatus))
    || [item.calledMarketCapUsd, item.peakMarketCapUsd, item.currentMarketCapUsd]
      .some((value) => numberValue(value) !== null)
  ) {
    return textValue(item.outcomeStatus) === "evaluated" ? "measured_call" : "call_detected";
  }
  return "research_publication";
}

export function AlphaThreadPost({ item }: { item: JsonObject }) {
  const timeZone = useBrowserTimeZone();
  const story = objectValue(item.alphaStory);
  const history = objectValue(story.history);
  const transitions = arrayValue(history.transitions)
    .map((candidate) => objectValue(candidate))
    .filter((candidate) => textValue(candidate.occurredAt))
    .slice(0, 4);
  const social = objectValue(story.social);
  const sourceCount = numberValue(social.independent_sources)
    ?? numberValue(social.independentSources)
    ?? numberValue(social.source_count)
    ?? numberValue(social.sourceCount);
  const href = textValue(item.href, `/alpha-threads/${encodeURIComponent(textValue(item.slug))}`);
  const state = humanize(textValue(story.state, "State not provided"));

  return (
    <article className={styles.alphaThreadCard}>
      <section className={styles.alphaThreadCopy}>
        <small><NotificationProceduralMark kind="story" /> One evolving story{sourceCount !== null ? ` · ${sourceCount} independent sources` : ""}</small>
        <h3>{textValue(item.title, "Alpha Thread")}</h3>
        <p>{textValue(item.summary, "No summary was included with this thread.")}</p>
        <div className={styles.alphaThreadTimeline}>
          {transitions.length ? transitions.map((transition, index) => (
            <span key={`${textValue(transition.transitionKey)}:${index}`}>
              <i />
              {humanize(textValue(transition.toState, "updated"))}
              <small>{formatTimestamp(textValue(transition.occurredAt), timeZone)}</small>
            </span>
          )) : (
            <span><i />Published<small>{formatTimestamp(textValue(item.publishedAt), timeZone)}</small></span>
          )}
        </div>
      </section>
      <footer className={styles.alphaThreadFooter}>
        <strong>{state}</strong>
        <small>{numberValue(story.confidence) !== null ? `${Math.round((numberValue(story.confidence) ?? 0) * 100)}% confidence` : "Evidence chronology"}</small>
        <ActionLink href={href}>Read Alpha Thread</ActionLink>
      </footer>
    </article>
  );
}

function TokenPost({ episode, profile }: { episode: PublicFeedEpisode; profile?: PublicFeedProfile }) {
  const touch = episode.touches[0];
  const identity = actorIdentity(touch.canonical_actor_key, touch.platform);
  const mint = episode.mint || episode.subject_key;
  const hasOutcome = [
    episode.geometry.current_market_cap_usd,
    episode.geometry.peak_market_cap_usd,
    episode.geometry.current_market_cap_sol,
    episode.geometry.peak_market_cap_sol,
    episode.geometry.current_multiple,
    episode.geometry.peak_multiple,
  ].some((value) => typeof value === "number" && Number.isFinite(value));
  const signal: MeasuredSignal = {
    id: episode.episode_key,
    eventAt: touch.event_time,
    horizon: null,
    status: hasOutcome ? "evaluated" : "pending",
    marketStatus: hasOutcome ? "evaluated" : "pending",
    qualificationReason: hasOutcome ? "exact_asset_measured" : "exact_asset_market_pending",
    call: null,
    source: {
      actorKey: touch.canonical_actor_key,
      handle: identity.handle,
      displayName: profile?.name || touch.actor_display_name || identity.name,
      imageUrl: profile?.imageUrl || touch.actor_image_url || null,
      platform: identity.provider,
      sourceUrl: touch.source_url || null,
      rank: null,
    },
    asset: {
      chainRef: "solana:mainnet",
      mint,
      ticker: episode.ticker || null,
      name: episode.display_name || null,
      imageUrl: null,
      identityStatus: episode.ticker || episode.display_name ? "resolved" : "partial",
    },
    evidence: {
      text: touch.thesis_text || "No call summary is available yet.",
    },
    postContext: null,
    surfaces: [{
      platform: identity.provider,
      sourceUrl: touch.source_url || null,
      sourceAccount: identity.handle,
      eventAt: touch.event_time,
      text: touch.thesis_text || "No call summary is available yet.",
      contentAuthor: profile?.name || touch.actor_display_name || identity.name,
      surfacePublisher: profile?.name || touch.actor_display_name || identity.name,
      amplifier: null,
    }],
    classification: {
      tone: signalTone(episode.current_state),
      intent: touch.touch_role || null,
      claimMode: null,
    },
    media: [],
    outcome: {
      calledMarketCapUsd: finiteNumber(episode.geometry.called_market_cap_usd),
      calledMarketCapSol: finiteNumber(episode.geometry.called_market_cap_sol),
      peakMarketCapUsd: finiteNumber(episode.geometry.peak_market_cap_usd),
      peakMarketCapSol: finiteNumber(episode.geometry.peak_market_cap_sol),
      currentMarketCapUsd: finiteNumber(episode.geometry.current_market_cap_usd),
      currentMarketCapSol: finiteNumber(episode.geometry.current_market_cap_sol),
      peakMultiple: finiteNumber(episode.geometry.peak_multiple),
      currentMultiple: finiteNumber(episode.geometry.current_multiple),
      marketAt: episode.geometry.market_at || null,
      observedAt: episode.geometry.market_at || null,
    },
    caller: null,
    episodeContext: null,
    signalChart: null,
  };
  return <MeasuredSignalCard mobileLayout="compact" signal={signal} />;
}

function NarrativePost({ generatedAt, narrative }: { generatedAt: string; narrative: PublicFeedNarrative }) {
  const timeZone = useBrowserTimeZone();
  const label = humanize(narrative.narrative_key);
  return (
    <EvidencePost
      actions={<ActionLink href={`/narratives/${encodeURIComponent(narrative.narrative_key)}`}>Narrative history</ActionLink>}
      author="caseui"
      authorKind="system"
      authorName="DALPHA Brain"
      authorPlatform="System synthesis"
      authorTitle="DALPHA Brain"
      badges={[
        { label: narrative.status, tone: narrativeTone(narrative.status) },
        { label: narrative.arc_stage, tone: "positive" },
        { label: `${Math.round(narrative.confidence * 100)}% confidence` },
      ]}
      engagement="versioned narrative intelligence"
      headline={`${label} · ${humanize(narrative.arc_stage || narrative.status)}`}
      kind="narrative"
      metrics={[
        { label: "Stage", value: humanize(narrative.arc_stage), note: narrative.status },
        { label: "Heat", value: String(Math.round(narrative.heat_score)), note: "attention momentum" },
        { label: "Confidence", value: `${Math.round(narrative.confidence * 100)}%`, note: "evidence bounded" },
      ]}
      sourceLabel="What changed in this narrative"
      timestamp={formatTimestamp(generatedAt, timeZone)}
    >
      <p>{narrative.summary || "This narrative is active, but a compact public summary is not available yet."}</p>
    </EvidencePost>
  );
}

function SocialPost({ tweet }: { tweet: PublicFeedTweet }) {
  const timeZone = useBrowserTimeZone();
  const engagement = tweet.like_count + tweet.reply_count + tweet.retweet_count + tweet.quote_count;
  const url = `https://x.com/${tweet.handle}/status/${tweet.id}`;
  return (
    <PlainSocialPostCard
      actions={<ActionLink href={url} kind="source" provider="x">Post</ActionLink>}
      authorHref={`/accounts/${encodeURIComponent(tweet.handle)}`}
      contentLabel={socialContentLabel(tweet.interaction_type)}
      dateTime={tweet.created_at || tweet.fetched_at || undefined}
      displayName={tweet.author_name || `@${tweet.handle}`}
      engagement={`${formatCompact(tweet.view_count)} views · ${formatCompact(engagement)} engagement`}
      handle={tweet.handle}
      imageUrl={tweet.author_image_url}
      text={tweet.text}
      timestamp={formatTimestamp(tweet.created_at || tweet.fetched_at, timeZone)}
    />
  );
}

function socialContentLabel(interactionType: string | null) {
  const normalized = (interactionType || "").trim().toLowerCase();
  if (normalized === "reply") return "Reply";
  if (normalized === "quote" || normalized === "quote_rt") return "Quote";
  if (normalized === "retweet" || normalized === "repost") return "Repost";
  return "Original post";
}

function uniqueNarratives(rows: PublicFeedNarrative[]) {
  const result = new Map<string, PublicFeedNarrative>();
  for (const row of rows) {
    const current = result.get(row.narrative_key);
    if (!current || row.heat_score > current.heat_score) result.set(row.narrative_key, row);
  }
  return [...result.values()].sort((left, right) => right.heat_score - left.heat_score);
}

function isRenderableSocialPost(tweet: PublicFeedTweet) {
  return Boolean(tweet.text.trim() || tweet.media_count);
}

function actorIdentity(actorKey: string, platform: string) {
  const telegram = platform === "telegram" || actorKey.startsWith("telegram:");
  const handle = actorKey.replace(/^x:/, "").replace(/^telegram:/, "").replace(/^@/, "") || "source";
  return { handle, name: telegram ? `TG @${handle}` : `@${handle}`, platformLabel: telegram ? "Telegram" : "X / Twitter", provider: telegram ? "telegram" as const : "x" as const };
}

function normalizeHandle(value: string) {
  return String(value || "").trim().toLowerCase().replace(/^x:/, "").replace(/^telegram:/, "").replace(/^@/, "");
}

function narrativeTone(status: string) {
  const normalized = status.toLowerCase();
  if (["invalidated", "exhausting", "cooling"].some((value) => normalized.includes(value))) return "warning" as const;
  return "positive" as const;
}

function formatTimestamp(value: string | null | undefined, timeZone: string) {
  if (!value) return "time not recorded";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(parsed);
}
function relativeTimestamp(value: string | null | undefined) {
  const timestamp = value ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(timestamp)) return "time not recorded";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}
function timestampScore(value: string | null) { const parsed = value ? new Date(value).getTime() : 0; return Number.isFinite(parsed) ? parsed : 0; }
function humanize(value: string) { return String(value || "narrative").replaceAll("_", " ").replaceAll("-", " "); }
function formatCompact(value: number | null) { return value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value); }

function finiteNumber(value?: number | null): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function signalTone(value?: string | null): string | null {
  const normalized = String(value || "").toLowerCase();
  if (["positive", "bullish", "supportive"].includes(normalized)) return "positive";
  if (["negative", "bearish", "critical"].includes(normalized)) return "negative";
  if (["risk", "warning", "cautionary"].includes(normalized)) return "warning";
  return null;
}

export function publicFeedItemKey(item: JsonObject): string {
  const signalEvent = objectValue(item.signalEvent);
  return textValue(
    item.feedItemId,
    textValue(
      item.publicationKey,
      textValue(
        item.signalId,
        textValue(
          item.storyId,
          textValue(
            textValue(
              item.insightId,
              textValue(
                signalEvent.eventId,
                [item.sourceUrl, item.publishedAt, item.title]
                  .map((value) => textValue(value))
                  .filter(Boolean)
                  .join("|"),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
