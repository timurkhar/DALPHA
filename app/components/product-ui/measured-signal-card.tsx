"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { CopyTokenAddress } from "@/components/copy-token-address";
import { EntityAvatar } from "@/components/entity-avatar";
import { EvidenceMediaGallery } from "@/components/evidence-media-gallery";
import type { MeasuredSignal } from "@/lib/measured-signals";
import { useBrowserTimeZone } from "@/lib/browser-time";
import { tokenHrefForChain } from "@/lib/chain-identity";
import { providerForExternalUrl } from "@/lib/provider-destinations";

import { ActionLink, EvidencePostFrame } from "./product-ui";
import { EvidenceEntityText } from "./evidence-entity-text";
import { SignalTimestamp } from "./signal-timestamp";
import { SignalThreadContext, type SocialSignalParent } from "./social-signal-frame";
import styles from "./measured-signal-card.module.css";

function sourceProfileHref(actorKey: string, rawHandle: string, platform = ""): string | undefined {
  const handle = rawHandle.replace(/^@/, "").trim();
  if (!handle) return undefined;
  if (platform.toLowerCase() === "telegram" || actorKey.startsWith("telegram:")) {
    return /^[A-Za-z0-9_]{5,32}$/.test(handle)
      ? `/channels/telegram/${encodeURIComponent(handle)}`
      : undefined;
  }
  return actorKey.startsWith("x:") ? `/accounts/${encodeURIComponent(handle)}` : undefined;
}

export function MeasuredSignalCard({
  arrival,
  bodyLineLimit,
  density = "feed",
  mobileLayout,
  rank,
  sideRail,
  signal,
  supplementaryActions,
  variant = "default",
}: {
  arrival?: "new" | null;
  bodyLineLimit?: number;
  density?: "feed" | "compact";
  /** Compact actions and a post-header timestamp on the mobile Feed/Rewards boards. */
  mobileLayout?: "compact";
  rank?: number;
  sideRail?: ReactNode;
  signal: MeasuredSignal;
  supplementaryActions?: ReactNode;
  /**
   * "participant" is a reward card on the participant's own page: the post
   * keeps only its own link, its time sits under the author, and the card's
   * own width (not the viewport) sizes the side rail, stacking the post above
   * it on a narrow card. The default renders every other surface as before.
   */
  variant?: "default" | "participant";
}) {
  const participant = variant === "participant";
  const [surfaceIndex, setSurfaceIndex] = useState(0);
  const timeZone = useBrowserTimeZone();
  const activeSurface = signal.surfaces[surfaceIndex] ?? {
    platform: signal.source.platform,
    sourceUrl: signal.source.sourceUrl,
    sourceAccount: signal.source.handle,
    eventAt: signal.eventAt,
    text: signal.evidence.text,
    contentAuthor: signal.source.displayName || signal.source.handle,
    surfacePublisher: signal.source.displayName || signal.source.handle,
    amplifier: null,
  };
  const tokenHref = tokenHrefForChain(signal.asset.chainRef, signal.asset.mint);
  const accountHref = sourceProfileHref(
    signal.source.actorKey,
    activeSurface.platform.toLowerCase() === "telegram"
      ? activeSurface.sourceAccount || (signal.source.actorKey.startsWith("telegram:") ? signal.source.handle : "")
      : signal.source.handle,
    activeSurface.platform,
  );
  const sourceName = activeSurface.contentAuthor || signal.source.displayName || (
    signal.source.handle ? `@${signal.source.handle}` : "Observed source"
  );
  const sourcePlatform = activeSurface.platform.toLowerCase() === "telegram"
    ? "Telegram"
    : "X / Twitter";
  const caller = signal.caller
    ? (() => {
        return {
          firstAt: formatTimestamp(signal.caller.firstAt, timeZone),
          firstCap: formatMarketCap(
            signal.caller.firstCapUsd,
          ),
          peakFromFirst: formatMultipleOptional(signal.caller.peakFromFirst),
          totalPosts: signal.caller.totalPosts,
          history: signal.caller.history.map((item) => ({
            at: formatTimestamp(item.at, timeZone),
            cap: formatMarketCap(
              item.capUsd,
            ),
          })),
        };
      })()
    : undefined;
  const episode = signal.episodeContext;
  const repeatOrdinal = signal.call?.mentionOrdinal ?? episode?.actorTouchOrdinal ?? 1;
  const isFollowUp = signal.call
    ? repeatOrdinal > 1
    : repeatOrdinal > 1 || (signal.caller?.totalPosts ?? 0) > 1;
  const episodeRole = signal.classification.intent === "reply" || signal.postContext?.kind === "reply"
    ? "Reply"
    : signal.postContext?.kind === "quote"
      ? "Quote"
    : isFollowUp
      ? "Follow-up"
      : signal.surfaces.length > 1
          ? "Cross-post"
          : null;
  const contentLabel = episodeRole === "Reply" || episodeRole === "Quote"
    ? episodeRole
    : isFollowUp
      ? `${formatOrdinal(repeatOrdinal)} mention`
      : "Original post";
  const market = measuredMarketPresentation(signal, caller, timeZone);
  const parentCandidate = signal.postContext?.parent;
  const relationship = signal.postContext?.kind === "quote" ? "Quote" : "Reply";
  const hasRelationship = signal.postContext?.kind === "reply" || signal.postContext?.kind === "quote";
  const parent: SocialSignalParent | null = hasRelationship ? {
    availability: parentCandidate?.availability ?? "reference_only",
    author: parentCandidate?.author ?? null,
    displayName: parentCandidate?.displayName || "Referenced account",
    eventLabel: parentCandidate?.eventAt ? formatTimestamp(parentCandidate.eventAt, timeZone) : null,
    handle: parentCandidate?.handle || "",
    imageUrl: parentCandidate?.imageUrl ?? null,
    sourceUrl: parentCandidate?.sourceUrl ?? null,
    text: parentCandidate?.text ? (
      <EvidenceEntityText
        mints={[{ chainRef: signal.asset.chainRef, value: signal.asset.mint }]}
        text={parentCandidate.text}
        tickers={signal.asset.ticker ? [signal.asset.ticker] : []}
      />
    ) : null,
  } : null;
  const timestamp = formatTimestamp(activeSurface.eventAt, timeZone);
  // A late Telegram call shows its post time; when it reached DALPHA is a tooltip.
  const arrivalTitle = signal.arrivedAt ? `Received ${formatTimestamp(signal.arrivedAt, timeZone)}` : undefined;
  const headerTime = participant
    ? { absolute: timestamp, title: arrivalTitle, value: activeSurface.eventAt }
    : undefined;
  const mobileTime = mobileLayout === "compact" && !participant
    ? { absolute: timestamp, title: arrivalTitle, value: activeSurface.eventAt }
    : undefined;
  const sourceAction = activeSurface.sourceUrl ? (
    <ActionLink
      href={activeSurface.sourceUrl}
      kind="source"
      provider={activeSurface.platform === "telegram" ? "telegram" : "x"}
    >
      {activeSurface.platform === "telegram" ? "Telegram" : "Post"}
    </ActionLink>
  ) : null;
  const hasActionRow = !participant || Boolean(sourceAction || supplementaryActions || activeSurface.amplifier);
  // The participant's own post needs no token actions: only the link to the post.
  const actions = participant ? (
    <>
      {sourceAction}
      {supplementaryActions}
    </>
  ) : (
    <>
      <CopyTokenAddress
        address={signal.asset.mint}
        className={styles.copyMintAction}
        label={shortAddress(signal.asset.mint)}
      />
      <ActionLink href={tokenHref} mobileLabel="Token" provider="dossier">Open token</ActionLink>
      {signal.asset.chainRef.toLowerCase().startsWith("solana") ? (
        <ActionLink
          href={`https://gmgn.ai/sol/token/${encodeURIComponent(signal.asset.mint)}`}
          kind="market"
          provider="gmgn"
        >
          GMGN
        </ActionLink>
      ) : null}
      {sourceAction}
      {isFollowUp
        && signal.call?.firstSourceUrl
        && signal.call.firstSourceUrl !== activeSurface.sourceUrl ? (
        <ActionLink
          href={signal.call.firstSourceUrl}
          kind="source"
          provider={providerForExternalUrl(signal.call.firstSourceUrl) === "telegram" ? "telegram" : "x"}
        >
          First call
        </ActionLink>
      ) : null}
      {supplementaryActions}
    </>
  );

  return (
    <EvidencePostFrame
      className={styles.approvedSignalCard}
      data-arrival={arrival ?? undefined}
      data-density={density}
      data-market-status={signal.status}
      data-mobile-layout={mobileLayout}
      data-post-anatomy="social-signal-v1"
      data-social-signal="true"
      data-variant={participant ? "participant" : undefined}
    >
      <div className={styles.approvedCardBody}>
        <section className={styles.approvedPostColumn}>
          {signal.surfaces.length > 1 ? (
            <div aria-label="Source surface selector" className={styles.surfaceSelector} role="group">
              <button
                aria-label="Previous source surface"
                onClick={() => setSurfaceIndex((current) => (
                  (current - 1 + signal.surfaces.length) % signal.surfaces.length
                ))}
                type="button"
              >
                Prev
              </button>
              <span>{surfaceIndex + 1}/{signal.surfaces.length} · {sourcePlatform}</span>
              <button
                aria-label="Next source surface"
                onClick={() => setSurfaceIndex((current) => (
                  (current + 1) % signal.surfaces.length
                ))}
                type="button"
              >
                Next
              </button>
            </div>
          ) : null}
          {parent ? (
            <div className={styles.approvedReplyComposition} data-relationship={relationship.toLowerCase()}>
              <SignalThreadContext parent={parent} relationship={relationship} />
              <div className={styles.approvedPostBody} data-kind="reply">
                <div className={styles.approvedPostHeader} data-signal-author-header>
                  <ApprovedAuthorIdentity
                    accountHref={accountHref}
                    compact
                    displayName={sourceName}
                    handle={activeSurface.sourceAccount || signal.source.handle || sourceName.replace(/^@/, "")}
                    imageUrl={signal.source.imageUrl}
                    platform={sourcePlatform}
                    time={headerTime}
                  />
                  <SignalPostKind contentLabel={contentLabel} mobileTime={mobileTime} rank={rank} />
                </div>
                <CollapsibleEvidenceText
                  lineLimit={bodyLineLimit}
                  mints={[{ chainRef: signal.asset.chainRef, value: signal.asset.mint }]}
                  text={activeSurface.text}
                  tickers={signal.asset.ticker ? [signal.asset.ticker] : []}
                />
                {signal.media.length ? <SignalMedia media={signal.media} sourceHandle={signal.source.handle} signalId={signal.id} /> : null}
                <div className={styles.approvedReplyMeta}>
                  <span>Follow-up post</span>
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.approvedPostBody} data-kind="original">
              <div className={styles.approvedPostHeader} data-signal-author-header>
                <ApprovedAuthorIdentity
                  accountHref={accountHref}
                  displayName={sourceName}
                  handle={activeSurface.sourceAccount || signal.source.handle || sourceName.replace(/^@/, "")}
                  imageUrl={signal.source.imageUrl}
                  platform={sourcePlatform}
                  time={headerTime}
                />
                <SignalPostKind contentLabel={contentLabel} mobileTime={mobileTime} rank={rank} />
              </div>
              <CollapsibleEvidenceText
                lineLimit={bodyLineLimit}
                mints={[{ chainRef: signal.asset.chainRef, value: signal.asset.mint }]}
                text={activeSurface.text}
                tickers={signal.asset.ticker ? [signal.asset.ticker] : []}
              />
              {signal.media.length ? <SignalMedia media={signal.media} sourceHandle={signal.source.handle} signalId={signal.id} /> : null}
            </div>
          )}
          {hasActionRow ? (
            <div className={styles.approvedActions}>
              <div className={styles.approvedActionList} data-signal-actions>
                {actions}
                {activeSurface.amplifier ? (
                  <span className={styles.approvedAmplifier}>Amplified by {activeSurface.amplifier}</span>
                ) : null}
              </div>
              {headerTime ? null : (
                <SignalTimestamp
                  absolute={timestamp}
                  className={styles.approvedSignalTime}
                  title={arrivalTitle}
                  value={activeSurface.eventAt}
                />
              )}
            </div>
          ) : null}
        </section>
        {sideRail ?? (
          <ApprovedCallPerformanceRail
            market={market}
            marketStatus={approvedMarketStatus(signal)}
            qualificationReason={signal.qualificationReason}
          />
        )}
      </div>
      {episode?.otherSources.length ? (
        <RelatedSources
          count={episode.independentActorCount}
          sources={episode.otherSources}
          ticker={signal.asset.ticker}
          totalPosts={episode.totalTouchCount}
        />
      ) : null}
    </EvidencePostFrame>
  );
}

function CollapsibleEvidenceText({
  lineLimit,
  mints,
  text,
  tickers,
}: {
  lineLimit?: number;
  mints: Array<{ chainRef: string; value: string }>;
  text: string;
  tickers: string[];
}) {
  const paragraphRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const safeLineLimit = lineLimit && lineLimit > 0 ? Math.floor(lineLimit) : undefined;
  const textStyle = safeLineLimit
    ? { "--post-text-line-limit": safeLineLimit } as CSSProperties & Record<`--${string}`, number>
    : undefined;

  useEffect(() => {
    setExpanded(false);
    setOverflowing(false);
  }, [safeLineLimit, text]);

  useEffect(() => {
    const paragraph = paragraphRef.current;
    if (!paragraph || !safeLineLimit || expanded) return;

    const measure = () => {
      setOverflowing(paragraph.scrollHeight > paragraph.clientHeight + 1);
    };
    const frame = window.requestAnimationFrame(measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(paragraph);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [expanded, safeLineLimit, text]);

  return (
    <>
      <p
        className={styles.approvedPostText}
        data-collapsed={safeLineLimit && !expanded ? "true" : undefined}
        ref={paragraphRef}
        style={textStyle}
      >
        <EvidenceEntityText mints={mints} text={text} tickers={tickers} />
      </p>
      {overflowing ? (
        <button
          aria-expanded={expanded}
          className={styles.postTextToggle}
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </>
  );
}

export function PlainSocialPostCard({
  actions,
  authorHref,
  contentLabel = "Original post",
  dateTime,
  displayName,
  engagement,
  handle,
  imageUrl,
  media,
  mobileLayout,
  platform = "X / Twitter",
  precedingContext,
  text,
  timestamp,
}: {
  actions?: ReactNode;
  authorHref?: string;
  contentLabel?: string;
  dateTime?: string;
  displayName: string;
  engagement?: string;
  handle: string;
  imageUrl?: string | null;
  media?: ReactNode;
  mobileLayout?: "compact";
  platform?: string;
  precedingContext?: ReactNode;
  text: ReactNode;
  timestamp: string;
}) {
  return (
    <EvidencePostFrame
      className={`${styles.approvedSignalCard} ${styles.approvedPlainPostCard}`}
      data-post-anatomy="social-signal-v1"
      data-post-kind="social"
      data-mobile-layout={mobileLayout}
      data-social-post="plain"
      data-social-signal="true"
    >
      <div className={styles.approvedCardBody}>
        <section className={styles.approvedPostColumn}>
          {precedingContext}
          <div className={styles.approvedPostBody} data-kind="plain">
            <div className={styles.approvedPostHeader} data-signal-author-header>
              <ApprovedAuthorIdentity
                accountHref={authorHref}
                displayName={displayName}
                handle={handle}
                imageUrl={imageUrl}
                platform={platform}
              />
              <SignalPostKind contentLabel={contentLabel} mobileTime={mobileLayout === "compact" ? { absolute: timestamp, value: dateTime } : undefined} />
            </div>
            <p>{text}</p>
            {media}
          </div>
          <div className={styles.approvedActions}>
            <div className={styles.approvedActionList} data-signal-actions>
              {actions}
            </div>
            <SignalTimestamp
              absolute={timestamp}
              className={`${styles.approvedSignalTime} ${styles.approvedPlainPostTime}`}
              detail={engagement}
              value={dateTime}
            />
            {mobileLayout === "compact" && engagement ? <small className={styles.approvedMobileEngagement}>{engagement}</small> : null}
          </div>
        </section>
      </div>
    </EvidencePostFrame>
  );
}

function ApprovedAuthorIdentity({
  accountHref,
  compact = false,
  displayName,
  handle,
  imageUrl,
  platform,
  time,
}: {
  accountHref?: string;
  compact?: boolean;
  displayName: string;
  handle: string;
  imageUrl?: string | null;
  platform: string;
  /** The post time as a line under the author (the participant variant). */
  time?: { absolute: string; title?: string; value: string };
}) {
  const normalizedHandle = handle.replace(/^@/, "");
  const author = (
    <span className={styles.approvedAuthorCopy}>
      <strong>@{normalizedHandle}</strong>
      <small>{displayName.replace(/^@/, "")} · {platform}</small>
    </span>
  );
  const identity = accountHref ? (
    <Link className={styles.approvedAccountLink} href={accountHref}>{author}</Link>
  ) : author;
  return (
    <div className={compact ? styles.approvedReplyAuthor : styles.approvedAuthorRow} data-signal-author-row>
      <EntityAvatar
        alt={`${displayName} avatar`}
        className={compact ? styles.approvedReplyAvatar : styles.approvedAvatar}
        imageUrl={imageUrl}
        label={(normalizedHandle || displayName || "S").slice(0, 2).toUpperCase()}
        seed={`approved-social:${normalizedHandle || displayName}`}
        shape="circle"
      />
      {time ? (
        <span className={styles.approvedAuthorStack}>
          {identity}
          <SignalTimestamp
            absolute={time.absolute}
            className={styles.approvedHeaderTime}
            title={time.title}
            value={time.value}
          />
        </span>
      ) : identity}
    </div>
  );
}

function SignalPostKind({
  contentLabel,
  mobileTime,
  rank,
}: {
  contentLabel: string;
  mobileTime?: { absolute: string; title?: string; value?: string };
  rank?: number;
}) {
  return (
    <div className={styles.approvedPostMeta}>
      <span className={styles.approvedPostKind}>
        {contentLabel}{rank ? ` · #${String(rank).padStart(2, "0")}` : ""}
      </span>
      {mobileTime ? (
        <SignalTimestamp absolute={mobileTime.absolute} className={styles.approvedMobileHeaderTime} title={mobileTime.title} value={mobileTime.value} />
      ) : null}
    </div>
  );
}

function SignalMedia({
  media,
  signalId,
  sourceHandle,
}: {
  media: MeasuredSignal["media"];
  signalId: string;
  sourceHandle: string;
}) {
  return (
    <EvidenceMediaGallery
      items={media.map((item, index) => ({
        alt: `Source media ${index + 1} from @${sourceHandle || "source"}`,
        height: item.height,
        url: item.url,
        width: item.width,
      }))}
      label={`Source media from @${sourceHandle || signalId}`}
    />
  );
}

function ApprovedCallPerformanceRail({
  market,
  marketStatus,
  qualificationReason,
}: {
  market: ReturnType<typeof measuredMarketPresentation>;
  marketStatus: ApprovedMarketStatus;
  qualificationReason: string | null;
}) {
  const multipleValue = market.currentMultiple
    ? Number.parseFloat(market.currentMultiple)
    : Number.NaN;
  const peakValue = market.peakMultiple
    ? Number.parseFloat(market.peakMultiple)
    : Number.NaN;
  const hasQualifiedPeak = marketStatus === "measured"
    && Number.isFinite(peakValue)
    && peakValue > 1.005;
  const leadValue = hasQualifiedPeak ? peakValue : multipleValue;
  const currentTone = Number.isFinite(multipleValue)
    ? multipleValue > 1
      ? "positive"
      : multipleValue < 1
        ? "negative"
        : "neutral"
    : "neutral";
  const tone = marketStatus === "invalidated"
    ? "negative"
    : Number.isFinite(leadValue)
      ? leadValue > 1
        ? "positive"
        : leadValue < 1
          ? "negative"
          : "neutral"
      : "neutral";
  const retraced = hasQualifiedPeak
    && Number.isFinite(multipleValue)
    && multipleValue < peakValue - .005;
  const railStyle = {
    "--checkpoint-now": checkpointPosition(multipleValue, peakValue),
  } as CSSProperties & Record<`--${string}`, string>;
  const hasBaseline = Boolean(market.cap && market.cap !== "—");

  return (
    <aside
      aria-label="Call Performance since the first actionable call"
      className={styles.approvedPerformanceRail}
      data-market-status={marketStatus}
      data-tone={tone}
    >
      <div className={styles.approvedPerformanceLead}>
        <span>{hasQualifiedPeak
          ? "PEAK AFTER CALL"
          : marketStatus === "tracking" && !hasBaseline
            ? "FIRST-CALL MEASUREMENT PENDING"
            : "CHANGE SINCE CALL"}</span>
        <strong>{hasQualifiedPeak ? market.peakMultiple : market.currentMultiple ?? "—"}</strong>
        <small>{hasQualifiedPeak ? market.peakChange : market.change ?? approvedLeadDetail(marketStatus, hasBaseline, qualificationReason)}</small>
      </div>
      {hasQualifiedPeak && Number.isFinite(multipleValue) ? (
        <div className={styles.approvedRetention} data-tone={currentTone}>
          <span>Now {market.currentMultiple ?? "—"}</span>
          <small>{market.change}{retraced ? " · retraced" : " · retained"}</small>
        </div>
      ) : null}
      <div
        aria-label="Call, latest checkpoint and peak market cap"
        className={styles.approvedCheckpointRail}
        style={railStyle}
      >
        <div aria-hidden="true" className={styles.approvedCheckpointLine}><i /><i /><i /></div>
        <dl>
          <ApprovedCheckpoint label="FIRST CALL" value={market.cap} />
          <ApprovedCheckpoint label="NOW" tone={currentTone} value={market.currentCap} />
          <ApprovedCheckpoint
            label="ATH AFTER CALL"
            tone={market.athCap && market.athCap !== "—" ? "peak" : "neutral"}
            value={market.athCap}
          />
        </dl>
      </div>
      <p className={styles.approvedEpisodeContext}>{market.context ?? market.status?.title}</p>
    </aside>
  );
}

type ApprovedMarketStatus = "measured" | "tracking" | "partial" | "invalidated" | "unavailable";

function approvedMarketStatus(signal: MeasuredSignal): ApprovedMarketStatus {
  const stored = signal.marketStatus?.trim().toLowerCase();
  if (stored === "invalidated" || stored === "partial" || stored === "tracking" || stored === "measured" || stored === "unavailable") {
    return stored;
  }
  if (signal.status === "evaluated") return "measured";
  if (signal.status === "pending") return "tracking";
  return "partial";
}

function approvedLeadDetail(
  status: ApprovedMarketStatus,
  hasBaseline: boolean,
  qualificationReason: string | null,
): string {
  if (qualificationReason === "market_checkpoint_before_first_call") {
    return "Stored price predates the first call";
  }
  if (qualificationReason?.includes("no_nearby_candle")) {
    return "No nearby trade was found";
  }
  if (qualificationReason === "no_trade_in_10m_window") {
    return "No trades found within 10 minutes before or after the call.";
  }
  if (status === "unavailable") return "Market data unavailable";
  if (status === "tracking" && !hasBaseline) return "Market data at call time is unavailable";
  if (!hasBaseline) return "First-call baseline unavailable";
  if (status === "tracking") return "Waiting for the next stored checkpoint";
  if (status === "invalidated") return "Latest checkpoint is below baseline";
  if (status === "partial") return "Change since the call is unavailable";
  return "Measured from the episode baseline";
}

function ApprovedCheckpoint({
  label,
  tone = "neutral",
  value,
}: {
  label: "FIRST CALL" | "NOW" | "ATH AFTER CALL";
  tone?: string;
  value?: string;
}) {
  return (
    <div data-checkpoint={label.toLowerCase()} data-tone={tone}>
      <dt>{label}</dt>
      <dd>{value && value !== "—" ? value : "—"}</dd>
    </div>
  );
}

function checkpointPosition(current: number, peak: number): string {
  if (!Number.isFinite(current) || !Number.isFinite(peak) || peak <= 1) return "50%";
  const normalized = Math.max(0, Math.min(1, (current - 1) / (peak - 1)));
  return `${5 + normalized * 90}%`;
}

function measuredMarketPresentation(
  signal: MeasuredSignal,
  caller: {
    firstAt: string;
    firstCap: string;
    peakFromFirst?: string;
    totalPosts: number;
    history: Array<{ at: string; cap: string }>;
  } | undefined,
  timeZone: string,
) {
  // Currency conversion belongs to the market owner. Missing T0 must not hide
  // an independently observed USD NOW or relabel native amounts as dollars.
  const hasBaseline = signal.outcome.calledMarketCapUsd !== null;
  const called = signal.outcome.calledMarketCapUsd;
  const current = signal.outcome.currentMarketCapUsd;
  const peak = signal.outcome.peakMarketCapUsd;
  const checkpointAt = signal.outcome.observedAt || signal.outcome.marketAt;
  const mentionOrdinal = signal.call?.mentionOrdinal ?? 1;
  const mentionCount = signal.call?.mentionCount ?? caller?.totalPosts ?? 1;
  const episodePostCount = signal.episodeContext?.totalTouchCount ?? mentionCount;
  const marketAtThisPost = signal.call?.marketAtThisPostUsd ?? null;
  const mentionDetail = mentionOrdinal > 1 && marketAtThisPost !== null
    ? `${formatOrdinal(mentionOrdinal)} mention at ${formatMarketCap(marketAtThisPost)}`
    : null;
  const relative = hasBaseline
    ? signal.outcome.currentMultiple ?? signal.outcome.peakMultiple
    : null;
  const relativeTone = relative === null
    ? "neutral" as const
    : relative > 1
      ? "positive" as const
      : relative < 1
        ? "negative" as const
        : "neutral" as const;
  const hasCheckpoint = current !== null || peak !== null;
  const status = signal.status === "unavailable"
    ? {
        title: "Outcome pending",
        detail: "Waiting for the next market observation",
        tone: "warning" as const,
      }
    : !hasCheckpoint
      ? {
          title: hasBaseline ? "Outcome pending" : "First call pending",
          detail: mentionDetail ?? (hasBaseline
            ? "Waiting for the next market observation"
            : "Waiting for the first market observation"),
          tone: "neutral" as const,
        }
      : checkpointAt
        ? {
            title: "Outcome updated",
            detail: mentionDetail
              ? `${mentionDetail} · ${formatTimestamp(checkpointAt, timeZone)}`
              : formatTimestamp(checkpointAt, timeZone),
            tone: relativeTone,
          }
        : undefined;

  return {
    title: "Call performance",
    layout: "signal" as const,
    capLabel: "First call",
    currentLabel: "Now",
    peakLabel: "ATH after call",
    cap: formatMarketCap(called),
    price: "—",
    currentCap: formatMarketCap(current),
    athCap: formatMarketCap(peak),
    currentMultiple: hasBaseline && current !== null
      ? formatMultipleOptional(signal.outcome.currentMultiple)
      : undefined,
    peakMultiple: hasBaseline && peak !== null
      ? formatMultipleOptional(signal.outcome.peakMultiple)
      : undefined,
    change: hasBaseline && current !== null && signal.outcome.currentMultiple !== null
      ? formatChange((signal.outcome.currentMultiple - 1) * 100)
      : undefined,
    peakChange: hasBaseline && peak !== null && signal.outcome.peakMultiple !== null
      ? formatChange((signal.outcome.peakMultiple - 1) * 100)
      : undefined,
    context: `First called ${caller?.firstAt ?? formatTimestamp(signal.eventAt, timeZone)} · ${episodePostCount} ${episodePostCount === 1 ? "post" : "posts"} in this episode`,
    caller,
    source: "",
    status,
  };
}

function RelatedSources({
  count,
  sources,
  ticker,
  totalPosts,
}: {
  count: number;
  sources: NonNullable<MeasuredSignal["episodeContext"]>["otherSources"];
  ticker: string | null;
  totalPosts: number;
}) {
  return (
    <div className={styles.relatedSources}>
      <div className={styles.relatedAvatarStack} aria-label={`${sources.length} related sources`}>
        {sources.slice(0, 5).map((source) => {
          const sourceHandle = source.handle || source.actorKey.split(":").at(-1) || "";
          const avatar = <EntityAvatar
            className={styles.relatedAvatar}
            imageUrl={source.imageUrl}
            label={(sourceHandle || source.displayName || "S").slice(0, 2).toUpperCase()}
            seed={`feed-source:${source.actorKey}`}
            shape="circle"
          />;
          const href = sourceProfileHref(source.actorKey, sourceHandle);
          return href ? (
            <Link href={href} key={source.actorKey} title={source.displayName || sourceHandle || source.actorKey}>
              {avatar}
            </Link>
          ) : <span key={source.actorKey}>{avatar}</span>;
        })}
      </div>
      <div className={styles.relatedCopy}>
        <strong>Also posting about {ticker ? `$${ticker}` : "this token"}</strong>
        <small>{count} independent accounts · {totalPosts} posts</small>
      </div>
    </div>
  );
}

function formatMarketCap(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const compact = formatCompactMagnitude(Math.abs(value));
  return `${value < 0 ? "-$" : "$"}${compact}`;
}

function formatCompactMagnitude(value: number): string {
  const scales: Array<[number, string]> = [
    [1_000_000_000_000, "T"],
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "K"],
  ];
  const [divisor, suffix] = scales.find(([threshold]) => value >= threshold) ?? [1, ""];
  const scaled = value / divisor;
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${scaled.toFixed(digits).replace(/\.0+$|(?<=\.[0-9])0$/, "")}${suffix}`;
}

function formatMultipleOptional(value: number | null): string | undefined {
  if (value === null) return undefined;
  return `${value.toFixed(value >= 10 ? 1 : 2)}×`;
}

function formatChange(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

function formatTimestamp(value: string, timeZone: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "time unavailable"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone,
      }).format(parsed);
}

function shortAddress(value: string): string {
  return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-6)}` : value;
}

function formatOrdinal(value: number): string {
  const safeValue = Math.max(1, Math.trunc(value));
  const mod100 = safeValue % 100;
  const suffix = mod100 >= 11 && mod100 <= 13
    ? "th"
    : safeValue % 10 === 1
      ? "st"
      : safeValue % 10 === 2
        ? "nd"
        : safeValue % 10 === 3
          ? "rd"
          : "th";
  return `${safeValue}${suffix}`;
}
