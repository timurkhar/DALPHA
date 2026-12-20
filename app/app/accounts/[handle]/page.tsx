import Link from "next/link";
import type { Metadata } from "next";
import {
  Boxes,
  MessageCircle,
} from "lucide-react";
import { notFound } from "next/navigation";
import { CopyTokenAddress } from "@/components/copy-token-address";
import { EntityAvatar } from "@/components/entity-avatar";
import { EvidenceMediaGallery } from "@/components/evidence-media-gallery";
import {
  MeasuredSignalCard,
  PlainSocialPostCard,
} from "@/components/product-ui/measured-signal-card";
import { EvidenceEntityText } from "@/components/product-ui/evidence-entity-text";
import { SocialSignalFrame } from "@/components/product-ui/social-signal-frame";
import {
  ActionBar,
  ActionLink,
  EvidenceFeed,
  EvidenceSpectrum,
  OnchainActivity,
  SemanticBadge,
} from "@/components/product-ui/product-ui";
import { TrenchRating } from "@/components/trench-rating";
import {
  AgentConclusions,
} from "@/components/public-views";
import { publicApiFetchResult } from "@/lib/api";
import {
  arrayValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";
import {
  measuredSignalFromPublicItem,
  type MeasuredSignal,
} from "@/lib/measured-signals";
import { providerForChainExplorer } from "@/lib/provider-destinations";
import { AccountCallShowcase } from "./account-call-showcase";
import { LinkedWalletPills, type LinkedWalletPill } from "./linked-wallet-pills";
import styles from "./account-dossier.module.css";

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const handle = decodeURIComponent((await params).handle).replace(/^@/, "").slice(0, 80);
  return { title: handle ? `@${handle}` : "Account dossier" };
}

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ activity?: string; activityPage?: string; callsPage?: string; stream?: string }>;
}) {
  const { handle: rawHandle } = await params;
  const query = await searchParams;
  const handle = decodeURIComponent(rawHandle).replace(/^@/, "").trim();
  const activeStream = query.stream === "onchain" ? "onchain" : "social";
  const activityFilter = query.activity === "calls" ? "calls" : "all";
  const activityPage = positiveInt(query.activityPage, 1);
  const callsPage = positiveInt(query.callsPage, 1);
  const result = await publicApiFetchResult<JsonObject>(
    `/api/public/v1/accounts/${encodeURIComponent(handle)}?callsPage=${callsPage}&callsPageSize=12&activity=${activityFilter}&activityPage=${activityPage}&activityPageSize=20`,
    { timeoutMs: 12_000 },
  );
  if (result.state === "not-found") {
    notFound();
  }
  const projectionUnavailable = result.state === "unavailable";
  const payload = result.state === "ok" ? result.data : {
    availability: "unavailable",
    entity: { kind: "account", handle },
    profile: { displayName: `@${handle}`, sourceUrl: `https://x.com/${handle}` },
    reputation: { state: "unrated", eligibleCalls: 0 },
    participantProfile: {},
    measuredCalls: [],
    recentPosts: [],
    activityStreams: {
      social: { availability: "unavailable", count: 0 },
      onchain: { availability: "paused", count: 0, items: [] },
    },
    publishedSignals: [],
    state: { coverage: "unavailable", freshness: "unknown" },
    sources: [],
  };

  const entity = objectValue(payload.entity);
  const state = objectValue(payload.state);
  const sources = arrayValue(payload.sources);
  const profile = objectValue(payload.profile);
  const reputation = objectValue(payload.reputation);
  const participant = objectValue(payload.participantProfile);
  const participantRelations = arrayValue(objectValue(payload.participantRelations).items);
  const participantDimensions = objectValue(participant.dimensions);
  const measuredCalls = arrayValue(payload.measuredCalls);
  const callPagination = objectValue(payload.callPagination);
  const currentCallsPage = numberValue(callPagination.page) ?? 1;
  const totalCallPages = numberValue(callPagination.totalPages) ?? 1;
  const totalBestCalls = numberValue(callPagination.totalItems) ?? measuredCalls.length;
  const totalCalls = numberValue(callPagination.historyTotalItems) ?? totalBestCalls;
  const recentPosts = arrayValue(payload.recentPosts);
  const activityPagination = objectValue(payload.activityPagination);
  const currentActivityPage = numberValue(activityPagination.page) ?? 1;
  const activityPageSize = numberValue(activityPagination.pageSize) ?? 20;
  const totalActivityItems = numberValue(activityPagination.totalItems) ?? recentPosts.length;
  const totalActivityPages = numberValue(activityPagination.totalPages) ?? 1;
  const publishedSignals = arrayValue(payload.publishedSignals);
  const activityStreams = objectValue(payload.activityStreams);
  const walletIdentity = objectValue(payload.walletIdentity);
  const linkedWallets = arrayValue(walletIdentity.items);
  // Pills in the "X profile" row: registry-confirmed and reviewed items alike, at most 12.
  const linkedWalletPills: LinkedWalletPill[] = linkedWallets.slice(0, 12).map((wallet) => {
    const address = textValue(wallet.address);
    const chainRef = textValue(wallet.chainRef, "solana:mainnet");
    const chainSlug = chainRef === "solana:mainnet" ? "solana-mainnet" : chainRef.replaceAll(":", "-");
    return {
      address,
      chainRef,
      href: textValue(wallet.href, address ? `/wallets/${encodeURIComponent(chainSlug)}/${encodeURIComponent(address)}` : "/wallets"),
      label: textValue(wallet.label, textValue(wallet.association) === "registry_confirmed" ? "Linked wallet" : "Observed wallet"),
    };
  });
  const onchainStream = objectValue(activityStreams.onchain);
  const onchainItems = arrayValue(onchainStream.items);
  const onchainAvailability = projectionUnavailable ? "unavailable" : textValue(onchainStream.availability, "paused");
  const profileLinks = arrayValue(profile.links)
    .map((value) => objectValue(value))
    .filter((value) => Boolean(textValue(value.url)));
  const resolvedHandle = textValue(entity.handle, handle);
  const displayName = textValue(profile.displayName, `@${resolvedHandle}`);
  const profileState = textValue(payload.profileState, "profiled");
  const identityOnly = profileState === "identity_only";
  const reputationState = textValue(reputation.state, "unrated");
  const eligibleCalls = numberValue(reputation.eligibleCalls) ?? 0;
  const observedCalls = numberValue(reputation.observedCalls) ?? measuredCalls.length;
  const observedMentions = numberValue(reputation.observedMentions) ?? measuredCalls.length;
  const outcomeBackedCalls = numberValue(reputation.measuredCalls) ?? 0;
  const meaningfulHitRate = numberValue(reputation.meaningfulHitRate);
  const meaningfulHitThreshold = numberValue(reputation.meaningfulHitThreshold) ?? 1.5;
  const participantRoleTags = profileTagLabels(participant.roles, "role");
  const roleTags = participantRoleTags.filter(isProductRole).slice(0, 4);
  if (!roleTags.length) roleTags.push(identityOnly ? "Linked identity" : "Observed Source");
  const performanceTags = outcomeBackedCalls >= 3
    && meaningfulHitRate !== null
    && meaningfulHitRate >= .6
    ? [`${Math.round(meaningfulHitRate * 100)}% reached ≥${meaningfulHitThreshold.toFixed(1)}×`]
    : [];
  const trackRecord = projectionUnavailable ? "Unavailable" : trackRecordLabel(reputationState, eligibleCalls);
  const dataAsOf = objectValue(sources[0]).dataAsOf ?? reputation.dataAsOf;
  const sourceScore = numberValue(reputation.sourceScore);
  const boundedSourceScore = sourceScore === null ? null : Math.max(0, Math.min(100, sourceScore));
  const publishedReliability = boundedSourceScore === null ? null : boundedSourceScore / 100;
  const ratingProgress = eligibleCalls >= 1
    ? `${observedCalls} calls · ${observedMentions} mentions · ${outcomeBackedCalls} outcome-backed`
    : `${observedCalls} calls · ${observedMentions} mentions · awaiting first outcome`;
  const accountSignals = measuredCalls
    .map((call, index) => measuredSignalFromPublicItem(call, {
      actorKey: `x:${resolvedHandle}`,
      handle: resolvedHandle,
      displayName,
      imageUrl: textValue(profile.imageUrl) || null,
      platform: "x",
      rank: index + 1,
    }))
    .filter((signal): signal is MeasuredSignal => signal !== null);
  const bestAccountSignals = accountSignals
    .filter((signal) => (
      signal.status === "evaluated"
      && (signal.outcome.peakMultiple ?? 0) > 1.005
      && (!signal.call || !signal.call.firstTouchKey || signal.call.touchKey === signal.call.firstTouchKey)
    ))
    .filter((signal, index, signals) => (
      signals.findIndex((candidate) => (
        (candidate.call?.sourceCallKey || candidate.id)
        === (signal.call?.sourceCallKey || signal.id)
      )) === index
    ))
    .sort((left, right) => (
      (right.outcome.peakMultiple ?? -1) - (left.outcome.peakMultiple ?? -1)
    ));
  const accountSignalsBySourceUrl = new Map(
    accountSignals
      .filter((signal) => signal.source.sourceUrl)
      .map((signal) => [sourcePostKey(signal.source.sourceUrl as string), signal]),
  );
  const socialActivity = recentPosts;

  return (
    <div className={`page-content account-dossier-page ${styles.page}`}>
      <Link className={`link-pill muted report-back-link account-back-link ${styles.backLink}`} href="/leaderboard">
        Back to accounts
      </Link>

      <div className={styles.workspaceFrame}>
      <header className={styles.hero}>
        <div className={styles.heroMain}>
          <div className={styles.heroAvatar}>
            <EntityAvatar
              alt={`Avatar for @${resolvedHandle}`}
              className={styles.avatar}
              imageUrl={textValue(profile.imageUrl)}
              label={resolvedHandle.slice(0, 2).toUpperCase()}
              loading="eager"
              seed={`account:${resolvedHandle}`}
              shape="circle"
            />
          </div>
          <div className={styles.heroCopy}>
            {identityOnly ? <span className={styles.profileEyebrow}>Wallet-linked identity</span> : null}
            <div aria-label="Account classifications" className={styles.classifications}>
              <div className={styles.classificationGroup}>
                <small>Role</small>
                <div className={styles.tagRow}>
                  {roleTags.map((label) => <SemanticBadge key={`role:${label}`} tone="account">{label}</SemanticBadge>)}
                </div>
              </div>
              {performanceTags.length ? (
                <div className={styles.classificationGroup}>
                  <small>Performance</small>
                  <div className={styles.tagRow}>
                    {performanceTags.map((label) => (
                      <SemanticBadge key={`performance:${label}`} tone="positive">{label}</SemanticBadge>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className={styles.titleRow}>
              <h1>@{resolvedHandle}</h1>
              {displayName && displayName !== `@${resolvedHandle}` ? <strong>{displayName}</strong> : null}
              <div className={styles.mobileRating} aria-label="Trench rating" data-measured={boundedSourceScore !== null}>
                <TrenchRating compact value={boundedSourceScore} />
                <span>{projectionUnavailable ? "Unavailable" : boundedSourceScore === null ? "Unrated" : `${boundedSourceScore.toFixed(1)} / 100`}</span>
              </div>
            </div>
            <p>{textValue(
              profile.bio,
              identityOnly
                ? `This public identity is linked to ${linkedWallets.length} observed wallet${linkedWallets.length === 1 ? "" : "s"}. Social analysis will appear after enough evidence is collected.`
                : "Calls, results and posting history.",
            )}</p>
            <div className={styles.heroActions}>
              <ActionBar ariaLabel="Account source and wallet links">
                <ActionLink href={textValue(profile.sourceUrl, `https://x.com/${resolvedHandle}`)} kind="source" provider="x">
                  X profile
                </ActionLink>
                {profileLinks.map((link) => (
                  <ActionLink
                    href={textValue(link.url)}
                    key={`${textValue(link.provider)}:${textValue(link.url)}`}
                    kind="source"
                    provider={textValue(link.provider) === "telegram" ? "telegram" : "x"}
                  >
                    {textValue(link.label, "External source")}
                  </ActionLink>
                ))}
                {linkedWalletPills.length ? <LinkedWalletPills wallets={linkedWalletPills} /> : null}
              </ActionBar>
            </div>
          </div>
        </div>
        <aside className={styles.heroTrench} data-measured={boundedSourceScore !== null}>
          <header>
            <span>Trench rating</span>
            <strong>{boundedSourceScore === null ? "Unrated" : boundedSourceScore.toFixed(1)}<small>{boundedSourceScore === null ? "" : "/ 100"}</small></strong>
          </header>
          <TrenchRating value={boundedSourceScore} />
          <footer>
            <span>Weak</span>
            <strong>{boundedSourceScore !== null ? `${eligibleCalls} ${eligibleCalls === 1 ? "call" : "calls"}` : ratingProgress}</strong>
            <span>Strong</span>
          </footer>
        </aside>
      </header>

      <section aria-label="Account identity facts" className={styles.identityRail}>
        <div><span>Platform</span><strong>X / Twitter</strong></div>
        <div><span>Audience</span><strong>{identityOnly ? "Not indexed" : `${formatCompact(profile.followers)} followers`}</strong></div>
        <div><span>Following</span><strong>{identityOnly ? "Not indexed" : formatCompact(profile.following)}</strong></div>
        <div><span>Observed posts</span><strong>{formatCompact(profile.postsObserved)}</strong></div>
      </section>

      <section className={styles.signalBoard} id="calls">
        <header className={styles.sectionHeading}>
          <div><h2>Best calls</h2><p>Ranked by market cap growth after the call.</p></div>
        </header>
        {bestAccountSignals.length ? (
          <AccountCallShowcase signals={bestAccountSignals} />
        ) : (
          <div className={styles.emptySignals} data-unavailable={projectionUnavailable ? "true" : "false"}>
            <strong>{projectionUnavailable ? "Call results are temporarily unavailable." : identityOnly ? "Alpha Profile analysis has not started" : "No positive measured calls yet"}</strong>
            <p>{projectionUnavailable
              ? "Please try again later."
              : identityOnly
                ? "This account is visible because it has a reviewed wallet identity. Social history and outcomes appear only after they are collected."
              : "Captured posts remain visible while outcome checkpoints accumulate."}</p>
          </div>
        )}
      </section>

      {identityOnly ? (
        <section className={styles.metricStrip} aria-label="Account analysis progression">
          <div><span>Wallet identity</span><strong>{linkedWallets.length}</strong><small>reviewed links</small></div>
          <div><span>Social profile</span><strong>Pending</strong><small>not indexed yet</small></div>
          <div><span>Measured calls</span><strong>—</strong><small>no outcome sample</small></div>
          <div><span>Source reputation</span><strong>Unrated</strong><small>evidence required</small></div>
          <div><span>Next layer</span><strong>Social</strong><small>profile + source history</small></div>
        </section>
      ) : (
        <section className={styles.metricStrip} aria-label="Account performance summary">
          <div><span>Call quality</span><strong>{formatScore(reputation.callQuality)}</strong><small>Results</small></div>
          <div><span>Earliness</span><strong>{formatScore(dimensionRatio(participantDimensions.earliness))}</strong><small>Call timing</small></div>
          <div><span>Market impact</span><strong>{formatScore(dimensionRatio(participantDimensions.market_impact))}</strong><small>Market response</small></div>
          <div><span>Meaningful wins</span><strong>{meaningfulHitRate === null ? "—" : `${Math.round(meaningfulHitRate * 100)}%`}</strong><small>Peaks ≥{meaningfulHitThreshold.toFixed(1)}×</small></div>
          <div><span>Calls</span><strong>{observedCalls}</strong><small /></div>
          <div><span>Calls with results</span><strong>{outcomeBackedCalls}</strong><small /></div>
        </section>
      )}

      <EvidenceSpectrum
        highLabel="Strong"
        lowLabel="Weak"
        middleLabel="Developing"
        position={publishedReliability === null ? null : (publishedReliability * 2) - 1}
        reading={projectionUnavailable
          ? "Projection unavailable"
          : identityOnly
            ? "Identity linked · analysis pending"
            : publishedReliability === null
              ? ratingProgress
              : `${Math.round(publishedReliability * 100)} / 100`}
        title="Source reputation"
        tone={projectionUnavailable || publishedReliability === null ? "unknown" : publishedReliability >= .65 ? "positive" : publishedReliability <= .35 ? "negative" : "neutral"}
      />

      {participantRelations.length ? (
        <section aria-label="Account relations" className={styles.participantRelationsSection}>
          <header className={styles.participantRelationsHeading}>
            <h2>Account relations</h2>
          </header>
          <div className={styles.participantRelationsStrip}>
            {participantRelations.map((relation, index) => {
              const target = objectValue(relation.target);
              const targetHandle = textValue(target.handle);
              const confidence = numberValue(relation.confidence);
              return (
                <Link className={styles.participantRelation} href={textValue(target.href, `/accounts/${encodeURIComponent(targetHandle)}`)} key={`${targetHandle}:${textValue(relation.relationType)}:${index}`}>
                  <EntityAvatar className={styles.participantRelationAvatar} imageUrl={textValue(target.imageUrl) || null} label={targetHandle.slice(0, 2).toUpperCase()} seed={`account:${targetHandle}`} shape="circle" />
                  <span className={styles.participantRelationText}>
                    <strong>@{targetHandle}</strong>
                    <b>{textValue(relation.relationType, "related to")}</b>
                    <small>{formatCompact(relation.evidenceCount)} evidence · {confidence === null ? "—" : Math.round(confidence * 100)}</small>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className={styles.productStack}>
      {projectionUnavailable ? (
        <AgentConclusions
          availability="unavailable"
          dataAsOf={dataAsOf}
          freshness="unknown"
          title="Account agent conclusions"
          value={[]}
        />
      ) : publishedSignals.length ? (
        <AgentConclusions
          dataAsOf={dataAsOf}
          freshness={textValue(state.freshness, "stored")}
          title="Account agent conclusions"
          value={publishedSignals}
        />
      ) : null}
      <section className={styles.evidenceTimeline} id="evidence">
        <header className={`${styles.sectionHeading} ${styles.activityHeading}`}>
          <div>
            <h2>{activeStream === "social" ? "Recent posts" : "On-chain activity"}</h2>
            {activeStream === "social" ? <p>Posts published by this account, newest first. Filter the history to posts that contain an attributed call.</p> : null}
          </div>
          <div className={styles.alphaScore}>
            <span>{activeStream === "social" ? "VISIBLE POSTS" : "VISIBLE EVENTS"}</span>
            <strong>{activeStream === "social" ? totalActivityItems : onchainItems.length}</strong>
            <small>{activeStream === "social" ? (activityFilter === "calls" ? "posts with calls" : "posts") : "linked on-chain"}</small>
          </div>
        </header>
        <nav aria-label="Account activity streams" className={styles.streamTabs}>
          <div className={styles.socialStreamTab} data-current={activeStream === "social" ? "true" : "false"}>
            <Link
              aria-current={activeStream === "social" ? "page" : undefined}
              className={styles.streamTabMain}
              href={`/accounts/${encodeURIComponent(resolvedHandle)}?stream=social#evidence`}
            >
              <MessageCircle aria-hidden="true" size={15} />
              <span><strong>Social activity</strong><small>{totalActivityItems} posts</small></span>
            </Link>
            {activeStream === "social" ? <div aria-label="Social activity filter" className={styles.activityFilter} role="group">
              <Link
                aria-current={activityFilter === "all" ? "page" : undefined}
                href={`/accounts/${encodeURIComponent(resolvedHandle)}?stream=social&activity=all#evidence`}
              >All posts</Link>
              <Link
                aria-current={activityFilter === "calls" ? "page" : undefined}
                href={`/accounts/${encodeURIComponent(resolvedHandle)}?stream=social&activity=calls#evidence`}
              >Calls</Link>
            </div> : null}
          </div>
          <Link
            aria-current={activeStream === "onchain" ? "page" : undefined}
            href={`/accounts/${encodeURIComponent(resolvedHandle)}?stream=onchain#evidence`}
          >
            <Boxes aria-hidden="true" size={15} />
            <span><strong>On-chain activity</strong>{onchainAvailability !== "paused" ? <small>{onchainItems.length} events</small> : null}</span>
          </Link>
        </nav>
        {activeStream === "social" && socialActivity.length ? <EvidenceFeed layout="compact">
          {socialActivity.map((post) => {
            const tickers = stringArray(post.tickers);
            const mints = stringArray(post.mints);
            const metrics = objectValue(post.metrics);
            const marketContext = objectValue(post.marketContext);
            const embeddedCallSignal = measuredSignalFromPublicItem(objectValue(post.callSignal), {
              actorKey: `x:${resolvedHandle}`,
              handle: resolvedHandle,
              displayName,
              imageUrl: textValue(profile.imageUrl) || null,
              platform: "x",
            });
            const matchedSignal = embeddedCallSignal
              ?? accountSignalsBySourceUrl.get(sourcePostKey(textValue(post.sourceUrl)));
            const primaryMint = textValue(
              marketContext.mint,
              matchedSignal?.asset.mint ?? mints[0] ?? "",
            );
            const evidenceMints = [primaryMint, ...mints]
              .filter(Boolean)
              .map((value) => ({ value }));
            const media = arrayValue(post.media)
              .map((value) => objectValue(value))
              .filter((value) => Boolean(textValue(value.url)));
            if (matchedSignal) {
              return (
                <MeasuredSignalCard
                  key={textValue(post.id)}
                  mobileLayout="compact"
                  signal={matchedSignal}
                />
              );
            }
            const postContext = objectValue(post.postContext);
            const parentContext = objectValue(postContext.parent);
            const relationshipKind = textValue(postContext.kind);
            const socialRole = relationshipKind === "quote"
              ? "Quote"
              : relationshipKind === "reply"
                ? "Reply"
                : socialSignalRole(textValue(post.interactionType));
            const hasStoredParent = ["reply", "quote"].includes(relationshipKind);
            const engagement = [
              `${formatCompact(metrics.views)} views`,
              `${formatCompact(postEngagement(metrics))} engagement`,
            ].join(" · ");
            return (
              <SocialSignalFrame
                key={textValue(post.id)}
                parent={hasStoredParent ? {
                  availability: textValue(parentContext.availability) === "available"
                    ? "available"
                    : "reference_only",
                  author: textValue(parentContext.author) || null,
                  displayName: textValue(parentContext.displayName, "Referenced account"),
                  eventLabel: textValue(parentContext.eventAt)
                    ? formatDate(parentContext.eventAt)
                    : null,
                  handle: textValue(parentContext.handle),
                  imageUrl: textValue(parentContext.imageUrl) || null,
                  sourceUrl: textValue(parentContext.sourceUrl) || null,
                  text: textValue(parentContext.text) ? (
                    <EvidenceEntityText
                      accounts
                      mints={evidenceMints}
                      text={textValue(parentContext.text)}
                      tickers={tickers}
                    />
                  ) : null,
                } : null}
                relationship={relationshipKind === "quote" ? "Quote" : "Reply"}
              >
                <PlainSocialPostCard
                mobileLayout="compact"
                actions={(
                  <>
                    {primaryMint ? (
                      <CopyTokenAddress
                        address={primaryMint}
                        className="token-evidence-copy"
                        label={shortAddress(primaryMint)}
                      />
                    ) : null}
                    {primaryMint ? <ActionLink href={`/tokens/${encodeURIComponent(primaryMint)}`} mobileLabel="Token">Open token</ActionLink> : null}
                    {tickers[0] ? <ActionLink href={`/ticker/${encodeURIComponent(tickers[0])}`}>Open ticker</ActionLink> : null}
                    {primaryMint ? <ActionLink href={`https://gmgn.ai/sol/token/${encodeURIComponent(primaryMint)}`} kind="market" provider="gmgn">GMGN</ActionLink> : null}
                    <ActionLink href={textValue(post.sourceUrl)} kind="source" provider="x">Post</ActionLink>
                  </>
                )}
                authorHref={`/accounts/${encodeURIComponent(resolvedHandle)}`}
                contentLabel={socialRole}
                dateTime={textValue(post.createdAt)}
                displayName={displayName}
                engagement={engagement}
                handle={resolvedHandle}
                imageUrl={textValue(profile.imageUrl) || null}
                media={media.length ? (
                  <EvidenceMediaGallery
                    items={media.map((item, index) => ({
                      alt: `Source media ${index + 1} from @${resolvedHandle}`,
                      height: numberValue(item.height),
                      url: textValue(item.url),
                      width: numberValue(item.width),
                    }))}
                    label={`Source media from @${resolvedHandle}`}
                  />
                ) : undefined}
                text={(
                  <EvidenceEntityText
                    accounts
                    mints={evidenceMints}
                    text={textValue(post.text)}
                    tickers={tickers}
                  />
                )}
                timestamp={formatDate(post.createdAt)}
                />
              </SocialSignalFrame>
            );
          })}
        </EvidenceFeed> : null}
        {activeStream === "social" && totalActivityItems > 0 ? (
          <footer className={styles.callPagination}>
            <span>
              {formatCompact(totalActivityItems)} {activityFilter === "calls" ? "posts with calls" : "posts"}
              {totalActivityPages > 1 ? ` · ${activityPageSize} per page` : ""}
            </span>
            {totalActivityPages > 1 ? (
              <nav aria-label="Social activity pagination">
                {currentActivityPage > 1 ? (
                  <Link className="link-pill" href={accountActivityHref(resolvedHandle, activityFilter, currentActivityPage - 1)}>Newer</Link>
                ) : <span />}
                <strong>{currentActivityPage} / {totalActivityPages}</strong>
                {currentActivityPage < totalActivityPages ? (
                  <Link className="link-pill" href={accountActivityHref(resolvedHandle, activityFilter, currentActivityPage + 1)}>Older</Link>
                ) : <span />}
              </nav>
            ) : null}
          </footer>
        ) : null}
        {activeStream === "social" && !socialActivity.length ? (
          <div className={styles.emptySignals} data-unavailable={projectionUnavailable ? "true" : "false"}>
            <strong>{projectionUnavailable ? "Captured-post projection unavailable" : identityOnly ? "Social profile not analyzed yet" : activityFilter === "calls" ? "No posts with attributed calls" : "No captured posts in this public window"}</strong>
            <p>{projectionUnavailable ? "This is a gateway state, not an empty source history." : identityOnly ? "The wallet identity remains useful while DALPHA builds the account evidence layer." : activityFilter === "calls" ? "Switch to All posts to see the rest of the captured activity." : "The page never substitutes demo evidence."}</p>
          </div>
        ) : null}
        {activeStream === "onchain" && onchainItems.length ? (
          <div className={styles.onchainFeed}>
            {onchainItems.map((item, index) => (
              <AccountOnchainActivity item={item} key={textValue(item.key, `onchain-${index}`)} />
            ))}
          </div>
        ) : null}
        {activeStream === "onchain" && !onchainItems.length && projectionUnavailable ? (
          <div className={styles.pausedStream}>
            <Boxes aria-hidden="true" size={20} />
            <div>
              <strong>Account projection unavailable</strong>
              <p>The page cannot distinguish stored on-chain coverage until the public gateway recovers.</p>
            </div>
          </div>
        ) : null}
      </section>
      </div>
      </div>
    </div>
  );
}

type AccountOnchainAction =
  | "buy"
  | "sell"
  | "transfer_in"
  | "transfer_out"
  | "supply_allocation"
  | "fee_recipient_changed"
  | "creator_fee_paid"
  | "commission_redirected"
  | "pre_promotion_buy"
  | "post_promotion_sell";

function AccountOnchainActivity({ item }: { item: JsonObject }) {
  const action = accountOnchainAction(textValue(item.eventKind));
  if (!action) return null;
  const walletAddress = textValue(item.walletAddress);
  const walletHandle = textValue(item.walletHandle).replace(/^@/, "");
  const assetAddress = textValue(item.assetAddress);
  const ticker = textValue(item.ticker);
  const chainRef = textValue(item.chainRef, "solana:mainnet");
  const amountUsd = numberValue(item.amountUsd);
  const amountNumeric = numberValue(item.amountNumeric);
  const marketCapUsd = numberValue(item.marketCapUsd);
  const transactionHash = textValue(item.transactionHash);
  const walletHref = walletAddress
    ? `/wallets/${encodeURIComponent(chainRef)}/${encodeURIComponent(walletAddress)}`
    : null;
  return (
    <OnchainActivity
      action={action}
      actions={(
        <>
          {assetAddress ? <ActionLink href={`/tokens/${encodeURIComponent(assetAddress)}`}>Token</ActionLink> : null}
          {transactionHash ? <ActionLink href={transactionExplorerUrl(chainRef, transactionHash)} kind="explorer" provider={providerForChainExplorer(chainRef)}>Transaction</ActionLink> : null}
        </>
      )}
      amount={amountUsd !== null
        ? money(amountUsd)
        : amountNumeric !== null
          ? formatCompact(amountNumeric)
          : "Amount unavailable"}
      asset={ticker ? `$${ticker}` : shortAddress(assetAddress)}
      marketCap={marketCapUsd !== null ? money(marketCapUsd) : "—"}
      note={textValue(item.note, chainRef === "solana:mainnet" ? "Solana · verified account link" : "Verified account link")}
      timestamp={formatDate(item.eventAt)}
      wallet={textValue(item.walletLabel, shortAddress(walletAddress))}
      walletHandle={walletHandle || null}
      walletHref={walletHref}
      walletImageUrl={textValue(item.walletImageUrl) || null}
    />
  );
}

function accountOnchainAction(value: string): AccountOnchainAction | null {
  const allowed: AccountOnchainAction[] = [
    "buy",
    "sell",
    "transfer_in",
    "transfer_out",
    "supply_allocation",
    "fee_recipient_changed",
    "creator_fee_paid",
    "commission_redirected",
    "pre_promotion_buy",
    "post_promotion_sell",
  ];
  return allowed.includes(value as AccountOnchainAction) ? value as AccountOnchainAction : null;
}

function transactionExplorerUrl(chainRef: string, hash: string): string {
  if (chainRef === "eip155:1") return `https://etherscan.io/tx/${encodeURIComponent(hash)}`;
  if (chainRef === "eip155:56") return `https://bscscan.com/tx/${encodeURIComponent(hash)}`;
  if (chainRef === "eip155:8453") return `https://basescan.org/tx/${encodeURIComponent(hash)}`;
  if (chainRef === "eip155:4663") return `https://robinhoodchain.blockscout.com/tx/${encodeURIComponent(hash)}`;
  return `https://solscan.io/tx/${encodeURIComponent(hash)}`;
}

function sourcePostKey(value: string): string {
  const tweetId = value.match(/\/status\/(\d+)/)?.[1];
  return tweetId || value.trim().toLowerCase();
}

function socialSignalRole(value: string): string {
  const normalized = value.trim().toLowerCase().replaceAll("_", " ");
  if (normalized === "reply" || normalized === "replied") return "Reply";
  if (normalized === "quote" || normalized === "quoted") return "Quote";
  if (normalized === "retweet" || normalized === "repost") return "Repost";
  if (normalized === "follow up" || normalized === "follow-up") return "Follow-up";
  return "Original post";
}

function price(value: unknown): string {
  const numeric = numberValue(value);
  if (numeric === null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumSignificantDigits: 6,
  }).format(numeric);
}

function ratioMultiple(numerator: number | null, denominator: number | null): string | undefined {
  if (numerator === null || denominator === null || denominator <= 0) return undefined;
  return multipleOptional(numerator / denominator);
}

function multipleOptional(value: unknown): string | undefined {
  const numeric = numberValue(value);
  return numeric === null ? undefined : `${numeric.toFixed(numeric >= 10 ? 1 : 2)}×`;
}

function ReputationLine({
  label,
  note,
  value,
  risk = false,
}: {
  label: string;
  note: string;
  value: unknown;
  risk?: boolean;
}) {
  const score = numberValue(value);
  const width = score === null ? 0 : Math.max(0, Math.min(100, score * 100));
  return (
    <article className={risk ? "risk" : ""}>
      <div><span>{label}</span><small>{note}</small></div>
      <div className="account-dimension-track"><i style={{ width: `${width}%` }} /></div>
      <strong>{score === null ? "—" : Math.round(score * 100)}</strong>
    </article>
  );
}

function formatCompact(value: unknown): string {
  const numeric = numberValue(value);
  return numeric === null
    ? "—"
    : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(numeric);
}

function formatScore(value: unknown): string {
  const score = numberValue(value);
  return score === null ? "—" : `${Math.round(score * 100)} / 100`;
}

function dimensionRatio(value: unknown): number | null {
  const score = numberValue(objectValue(value).score);
  return score === null ? null : Math.max(0, Math.min(1, score / 100));
}

function formatDate(value: unknown): string {
  const numeric = numberValue(value);
  const parsed = new Date(numeric ?? textValue(value));
  return Number.isNaN(parsed.getTime())
    ? "time unavailable"
    : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(parsed);
}

function postEngagement(metrics: JsonObject): number {
  return ["likes", "replies", "reposts", "quotes"]
    .reduce((total, key) => total + (numberValue(metrics[key]) ?? 0), 0);
}

function shortAddress(value: string): string {
  return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value || "Exact token";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}

function profileTagLabels(value: unknown, field: string, fallback = ""): string[] {
  const labels = arrayValue(value)
    .map((row) => productLabel(textValue(row[field])))
    .filter(Boolean);
  return labels.length ? labels : fallback ? [productLabel(fallback)] : [];
}

function productLabel(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function trackRecordLabel(status: string, eligibleCalls: number): string {
  if (status === "measured" || eligibleCalls >= 1) return "Measured track record";
  if (eligibleCalls > 0) return "Early track record";
  return "Not yet rated";
}

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function accountCallsHref(handle: string, page: number, stream: "social" | "onchain") {
  const search = new URLSearchParams();
  if (page > 1) search.set("callsPage", String(page));
  if (stream === "onchain") search.set("stream", "onchain");
  const suffix = search.toString();
  return `/accounts/${encodeURIComponent(handle)}${suffix ? `?${suffix}` : ""}#calls`;
}

function accountActivityHref(handle: string, activity: "all" | "calls", page: number) {
  const search = new URLSearchParams({ stream: "social", activity });
  if (page > 1) search.set("activityPage", String(page));
  return `/accounts/${encodeURIComponent(handle)}?${search.toString()}#evidence`;
}

function isProductRole(label: string): boolean {
  return [
    "Founder",
    "Developer",
    "Onchain Trader",
    "Researcher",
    "Risk Researcher",
    "News Source",
    "Caller",
    "Amplifier",
    "Observed Participant",
    "Observed Source",
  ].includes(label);
}

function money(value: unknown): string {
  const numeric = numberValue(value);
  return numeric === null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        notation: "compact",
        maximumFractionDigits: 2,
      }).format(numeric);
}
