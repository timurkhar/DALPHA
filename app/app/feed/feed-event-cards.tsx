"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { EntityAvatar } from "@/components/entity-avatar";
import { EvidenceEntityText } from "@/components/product-ui/evidence-entity-text";
import { ActionLink } from "@/components/product-ui/product-ui";
import { useBrowserTimeZone } from "@/lib/browser-time";
import { tokenHrefForChain } from "@/lib/chain-identity";
import { arrayValue, entityHref, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";

import styles from "./feed-event-cards.module.css";

/*
 * Feed event cards (operator-approved redesign, 2026-09-28): coin threads,
 * attention growth, caller receipts, attention state, first-call digests and
 * token research. One frame, one time per card, circle avatars, links that
 * highlight without underline. Attention spark and account research keep
 * their own components.
 */

const STAGES = ["watch", "heating", "confirmed", "extended"] as const;
const STAGE_LABELS: Record<(typeof STAGES)[number], string> = {
  watch: "Forming", heating: "Accelerating", confirmed: "Confirmed", extended: "Extended",
};
const FEED_STAGES: readonly string[] = STAGES;
const LADDER_LIMIT = 6;
const ROW_LIMIT = 6;
const ORBIT_LIMIT = 5;
// Up to four nodes keep the original slots; five or six (the last one may be "+N") use a taller ellipse.
const ORBIT_SLOTS: readonly (readonly string[])[] = [[], ["rm"], ["lm", "rm"], ["lm", "tr", "br"], ["tl", "tr", "bl", "br"]];
const ORBIT_SLOTS_WIDE: readonly string[] = ["ul", "ur", "ll", "lr", "ml", "mr"];

type Token = { mint: string; chain: string; ticker: string; imageUrl: string; href: string };
type Person = { handle: string; imageUrl: string };
type Caller = { key: string; handle: string; label: string; imageUrl: string; firstAt: string; marketCap: number | null };
type ReceiptRow = { key: string; ticker: string; seed: string; imageUrl: string; href: string | null; marketCap: number | null; peak: number | null };
type DigestRow = { key: string; handle: string; accountImageUrl: string; ticker: string; seed: string; tokenImageUrl: string; tokenHref: string | null; multiple: number; duration: string; calledMarketCapUsd: number | null; eventAt: string; sourceUrl: string };

type CoinLadder = {
  kind: "coin_ladder";
  token: Token;
  callers: Caller[];
  spark: boolean;
  newestKey: string;
  time: string;
};
type CoinSpark = { kind: "coin_spark"; token: Token; caller: Caller; time: string };
type AttentionGrowth = {
  kind: "attention_growth";
  token: Token;
  previous: number;
  current: number;
  added: number;
  newest: string;
  orbit: Person[];
  sources: Person[];
  linkedCount: number;
  post: { handle: string; text: string; sourceUrl: string } | null;
  time: string;
};
type CallerReceipts = { kind: "caller_receipts"; account: Person; days: number; distinct: number; hits: number; best: number | null; rows: ReceiptRow[]; time: string };
type Checkpoint = { multiple: number; horizon: string; metric: string };
type StateLadder = { kind: "state_ladder"; token: Token; stage: string; handle: string; signal: string; checkpoint: Checkpoint | null; time: string };
type FirstCallsDigest = { kind: "first_calls_digest"; rows: DigestRow[]; time: string };
type Research = {
  kind: "published_research";
  subject: { label: string; seed: string; imageUrl: string; href: string | null };
  headline: string;
  body: string;
  boundary: string;
  readHref: string | null;
  narrativeHref: string | null;
  sourceUrl: string;
  sources: string[];
  time: string;
};
type Model = CoinLadder | CoinSpark | AttentionGrowth | CallerReceipts | StateLadder | FirstCallsDigest | Research;

/** True when this item is rendered by one of the event cards below. */
export function hasFeedEventCard(item: JsonObject): boolean {
  return eventCardModel(item) !== null;
}

/** The event card for an item, or null when it is not one of these anatomies or not eligible. */
export function FeedEventCard({ arrival, item }: { arrival?: "new" | null; item: JsonObject }) {
  const model = eventCardModel(item);
  return model ? <ModelCard arrival={arrival ?? null} model={model} /> : null;
}

function eventCardModel(item: JsonObject): Model | null {
  switch (textValue(item.anatomyKind)) {
    case "coin_thread": return coinThreadModel(item);
    case "attention_growth": return attentionGrowthModel(item);
    case "caller_receipts": return callerReceiptsModel(item);
    case "state_ladder": return stateLadderModel(item);
    case "first_calls_digest": return firstCallsDigestModel(item);
    case "published_research": return researchModel(item);
    default: return null;
  }
}

type Arrival = "new" | null;

function ModelCard({ arrival, model }: { arrival: Arrival; model: Model }) {
  switch (model.kind) {
    case "coin_ladder": return <CoinLadderCard arrival={arrival} model={model} />;
    case "coin_spark": return <CoinSparkCard arrival={arrival} model={model} />;
    case "attention_growth": return <AttentionGrowthCard arrival={arrival} model={model} />;
    case "caller_receipts": return <CallerReceiptsCard arrival={arrival} model={model} />;
    case "state_ladder": return <StateLadderCard arrival={arrival} model={model} />;
    case "first_calls_digest": return <FirstCallsDigestCard arrival={arrival} model={model} />;
    case "published_research": return <ResearchCard arrival={arrival} model={model} />;
  }
}

/* ------------------------------------------------------------------ models */

// Eligibility mirrors the original cards, so a variant exists exactly when the original renders.

function coinThreadModel(item: JsonObject): CoinLadder | CoinSpark | null {
  const token = tokenOf(objectValue(item.object));
  const thread = objectValue(item.coinThread);
  const raw = arrayValue(thread.callers);
  const spark = textValue(objectValue(thread.spark).reason) === "first_material_spark";
  if (!token || (raw.length < 2 && !(raw.length >= 1 && spark))) return null;
  const callers = raw.map((caller, index): Caller => {
    const key = textValue(caller.actorKey, `caller:${index}`);
    const handle = cleanHandle(textValue(caller.handle));
    return {
      key,
      handle,
      label: handle ? `@${handle}` : cleanHandle(key.replace(/^telegram:/i, "")),
      imageUrl: textValue(caller.imageUrl),
      firstAt: textValue(caller.firstAt),
      marketCap: numberValue(caller.calledMarketCapUsd),
    };
  });
  if (callers.length === 1) {
    const [caller] = callers;
    return { kind: "coin_spark", token, caller, time: textValue(item.eventAt, caller.firstAt) };
  }
  const latest = latestOf(callers.map((caller) => caller.firstAt));
  const newest = callers.find((caller) => caller.firstAt && caller.firstAt === latest);
  return {
    kind: "coin_ladder",
    token,
    callers: [...callers].sort(byMarketCapThenTime),
    spark,
    newestKey: newest?.key ?? "",
    time: spark ? textValue(item.eventAt, latest) : latest || textValue(item.eventAt),
  };
}

function attentionGrowthModel(item: JsonObject): AttentionGrowth | null {
  const token = tokenOf(objectValue(item.object));
  const growth = objectValue(item.attentionGrowth);
  const current = numberValue(growth.currentIndependentAuthors);
  const previous = numberValue(growth.previousIndependentAuthors);
  const added = numberValue(growth.newIndependentAuthors);
  if (!token || added === null || added <= 0 || current === null || previous === null) return null;
  const evidence = objectValue(item.evidence);
  const linked = arrayValue(evidence.sources).filter((source) => textValue(source.handle));
  const sources = uniquePeople(linked.map((source) => ({
    handle: cleanHandle(textValue(source.handle)),
    imageUrl: textValue(source.imageUrl),
  })));
  const mentions = arrayValue(evidence.recentMentions);
  // Mentions arrive oldest first, so the last one is the post that grew the count.
  const latest = [...mentions].reverse().find((mention) => cleanHandle(textValue(mention.handle)));
  const latestHandle = latest ? cleanHandle(textValue(latest.handle)) : "";
  const newest = added === 1 && latestHandle && sameMinute(textValue(latest?.eventAt), textValue(item.eventAt)) ? latestHandle : "";
  let orbit = sources.slice(0, ORBIT_LIMIT);
  if (newest && !orbit.some((source) => sameHandle(source.handle, newest))) {
    orbit = [...orbit.slice(0, ORBIT_LIMIT - 1), { handle: newest, imageUrl: sources.find((source) => sameHandle(source.handle, newest))?.imageUrl ?? "" }];
  }
  // Same cited post as the original card.
  const cited = [...mentions].reverse().find((mention) => textValue(mention.sourceUrl) && textValue(mention.summary));
  return {
    kind: "attention_growth",
    token,
    previous,
    current,
    added,
    newest,
    orbit,
    sources,
    linkedCount: numberValue(evidence.sourceCount) ?? current,
    post: cited
      ? { handle: textValue(cited.handle, "source").replace(/^@/, ""), text: textValue(cited.summary), sourceUrl: textValue(cited.sourceUrl) }
      : null,
    time: textValue(item.eventAt),
  };
}

function callerReceiptsModel(item: JsonObject): CallerReceipts | null {
  const receiptWindow = objectValue(item.receiptWindow);
  const assets = arrayValue(receiptWindow.assets);
  const subject = objectValue(item.object);
  const handle = cleanHandle(textValue(subject.label));
  if (!handle || assets.length < 3) return null;
  const rows = assets.map((asset, index): ReceiptRow => {
    const mint = textValue(asset.mint);
    const chain = textValue(asset.chainRef);
    return {
      key: `${chain}:${mint}:${index}`,
      ticker: tickerOf(textValue(asset.ticker, mint.slice(0, 6))),
      seed: mint || String(index),
      imageUrl: textValue(asset.tokenImageUrl),
      href: mint ? tokenHrefForChain(chain, mint) : null,
      marketCap: numberValue(asset.calledMarketCapUsd),
      peak: numberValue(asset.peakMultiple),
    };
  }).sort((left, right) => (right.peak ?? -1) - (left.peak ?? -1));
  const peaks = rows.map((row) => row.peak).filter((value): value is number => value !== null);
  return {
    kind: "caller_receipts",
    account: { handle, imageUrl: textValue(subject.imageUrl) },
    days: numberValue(receiptWindow.days) ?? 7,
    distinct: numberValue(receiptWindow.distinctAssets) ?? assets.length,
    hits: numberValue(receiptWindow.hitsAt2x) ?? peaks.filter((value) => value >= 2).length,
    best: peaks.length ? Math.max(...peaks) : null,
    rows,
    time: textValue(item.eventAt),
  };
}

function stateLadderModel(item: JsonObject): StateLadder | null {
  const token = tokenOf(objectValue(item.object));
  const transition = objectValue(item.stateTransition);
  const previous = textValue(transition.previous).toLowerCase();
  const stage = textValue(transition.current).toLowerCase();
  const sourceUrl = textValue(item.sourceUrl);
  const measurement = objectValue(item.measurement);
  const initialWatch = transition.previous === null && transition.current === "WATCH" && transition.signalKind === "first_actionable";
  if (!token || (!previous && !initialWatch) || !FEED_STAGES.includes(stage) || previous === stage || (!sourceUrl && !textValue(measurement.checkpointKey))) return null;
  const measuredMultiple = numberValue(measurement.currentMultiple);
  return {
    kind: "state_ladder",
    token,
    stage,
    handle: cleanHandle(textValue(item.handle)),
    signal: textValue(transition.signalKind).replaceAll("_", " "),
    // A transition moved by a market check reads as that check, not as another account.
    checkpoint: measuredMultiple !== null && textValue(measurement.observedAt)
      ? { multiple: measuredMultiple, horizon: textValue(measurement.horizon, "recorded"), metric: textValue(measurement.metric) }
      : null,
    time: textValue(item.eventAt),
  };
}

function firstCallsDigestModel(item: JsonObject): FirstCallsDigest | null {
  const calls = arrayValue(objectValue(item.firstCallsDigest).calls)
    .filter((call) => (numberValue(call.currentMultiple) ?? 0) >= 1.2 && textValue(call.measuredAt));
  if (!calls.length) return null;
  const rows = calls.map((call, index): DigestRow => {
    const mint = textValue(call.mint);
    const chain = textValue(call.chainRef);
    return {
      key: textValue(call.touchKey, String(index)),
      handle: cleanHandle(textValue(call.handle)),
      accountImageUrl: textValue(call.imageUrl),
      ticker: tickerOf(textValue(call.ticker, mint.slice(0, 6))),
      seed: mint || String(index),
      tokenImageUrl: textValue(call.tokenImageUrl),
      tokenHref: mint ? tokenHrefForChain(chain, mint) : null,
      multiple: numberValue(call.currentMultiple) ?? 1,
      duration: elapsed(textValue(call.eventAt), textValue(call.measuredAt)),
      calledMarketCapUsd: numberValue(call.calledMarketCapUsd),
      eventAt: textValue(call.eventAt),
      sourceUrl: textValue(call.sourceUrl),
    };
  }).sort((left, right) => right.multiple - left.multiple);
  return { kind: "first_calls_digest", rows, time: textValue(item.eventAt) };
}

function researchModel(item: JsonObject): Research | null {
  // Account research keeps its own evidence-post component.
  if (cleanHandle(textValue(item.handle))) return null;
  const object = objectValue(item.object);
  const objectKind = textValue(object.kind);
  const mint = textValue(object.mint) || textValue(object.address)
    || (["token", "asset"].includes(objectKind) ? textValue(object.key).split(":").at(-1) ?? "" : "");
  const publicSlug = textValue(item.publicSlug);
  const readHref = publicSlug ? `/journal-brain/${encodeURIComponent(publicSlug)}` : null;
  const sourceUrl = textValue(item.sourceUrl);
  const label = mint ? tickerOf(textValue(object.ticker, textValue(object.label, mint.slice(0, 6)))) : textValue(object.label, "Research");
  return {
    kind: "published_research",
    subject: {
      label,
      seed: mint || label,
      imageUrl: textValue(object.imageUrl),
      href: mint ? tokenHrefForChain(textValue(object.chainRef), mint) : readHref,
    },
    headline: textValue(item.title, textValue(item.displayName)),
    body: textValue(item.summary),
    boundary: textValue(item.invalidationRule),
    readHref,
    narrativeHref: objectKind === "narrative" ? entityHref(object) : null,
    sourceUrl,
    sources: [...new Set(arrayValue(item.sources)
      .map((source) => textValue(source.sourceUrl))
      .filter((url) => /^https?:\/\//i.test(url) && url !== sourceUrl))].slice(0, 5),
    time: textValue(item.publishedAt, textValue(item.eventAt)),
  };
}

/* ------------------------------------------------------------------ cards */

function CoinLadderCard({ arrival, model }: { arrival: Arrival; model: CoinLadder }) {
  const timeZone = useBrowserTimeZone();
  const { token } = model;
  const shown = model.callers.slice(0, LADDER_LIMIT);
  const hidden = model.callers.length - shown.length;
  const ladderStyle = { "--ladder-count": shown.length + (hidden > 0 ? 1 : 0) } as CSSProperties;
  return (
    <CardShell
      arrival={arrival}
      anatomy="coin_thread"
      avatar={<TokenAvatar className={styles.avatar} token={token} />}
      identityHref={token.href}
      kind={model.spark ? "First attention spark" : "Calls building on one coin"}
      kindInline
      subtitle={`${model.callers.length} callers`}
      time={model.time}
      timeAt="head"
      title={<span className={styles.title}>{token.ticker}</span>}
      variant="coin-ladder"
    >
      <div className={styles.ladderScroll}>
        <ol aria-label="Callers from lowest to highest market cap" className={styles.ladder} style={ladderStyle}>
          {shown.map((caller) => {
            const cap = marketCap(caller.marketCap);
            return (
              <li data-newest={caller.key === model.newestKey ? "true" : undefined} key={caller.key}>
                <span className={styles.ladderCap}>{cap ? `${cap} MC` : ""}</span>
                <i aria-hidden="true" className={styles.ladderDot} />
                {caller.handle ? (
                  <Link className={styles.ladderAccount} href={accountHref(caller.handle)}>
                    <PersonAvatar className={styles.ladderAvatar} person={caller} />
                    <span>@{caller.handle}</span>
                  </Link>
                ) : (
                  <span className={styles.ladderAccount}><span>{caller.label}</span></span>
                )}
                <span className={styles.ladderDate}>{dateTime(caller.firstAt, timeZone)}</span>
              </li>
            );
          })}
          {hidden > 0 ? (
            <li data-overflow="true">
              <span className={styles.ladderCap} />
              <i aria-hidden="true" className={styles.ladderDot} />
              <span className={styles.ladderMore}>+{hidden}</span>
              <span className={styles.ladderDate} />
            </li>
          ) : null}
        </ol>
      </div>
    </CardShell>
  );
}

// One strip: coin, kind, the call, time on the right.
function CoinSparkCard({ arrival, model }: { arrival: Arrival; model: CoinSpark }) {
  const { caller, token } = model;
  const cap = marketCap(caller.marketCap);
  return (
    <article className={styles.card} data-anatomy="coin_thread" data-arrival={arrival ?? undefined} data-feed-event-card="coin_thread" data-variant="strip">
      <div className={styles.strip}>
        <Link className={styles.identityLink} href={token.href}>
          <TokenAvatar className={styles.stripAvatar} token={token} />
          <span className={styles.title}>{token.ticker}</span>
        </Link>
        <span className={styles.kindInline}>First attention spark</span>
        <div className={styles.callLine}>
          {caller.handle ? (
            <>
              <Link className={`${styles.accountLink} ${styles.inlineAccount}`} href={accountHref(caller.handle)}>
                <PersonAvatar className={styles.sparkAvatar} person={caller} />
                @{caller.handle}
              </Link>
              {" called "}
            </>
          ) : "First call on "}
          <Link className={styles.tickerLink} href={token.href}>{token.ticker}</Link>
          {cap ? ` at ${cap} MC` : null}
        </div>
        <span className={styles.stripTime}><CardTime value={model.time} /></span>
      </div>
    </article>
  );
}

function AttentionGrowthCard({ arrival, model }: { arrival: Arrival; model: AttentionGrowth }) {
  const { token } = model;
  const shown = model.orbit.slice(0, ORBIT_LIMIT);
  // The orbit remains compact while the expanded list exposes every bounded source.
  const overflow = Math.max(0, Math.max(model.current, model.linkedCount) - shown.length);
  const nodes = shown.length + (overflow > 0 ? 1 : 0);
  const wide = nodes > 4;
  const slots = wide ? ORBIT_SLOTS_WIDE : ORBIT_SLOTS[nodes];
  const breadth = model.previous > 0 ? `+${Math.round((model.added / model.previous) * 100)}%` : "new";
  const media = (
    <>
      <div className={styles.orbit} data-count={nodes} data-layout={wide ? "wide" : undefined}>
        <span aria-hidden="true" className={styles.orbitRing} />
        <div className={styles.orbitCore}>
          <TokenAvatar className={styles.coreAvatar} token={token} />
          <Link className={styles.coreTicker} href={token.href}>{token.ticker}</Link>
          <span className={styles.coreState}>attention growth</span>
        </div>
        {shown.map((person, index) => (
          <Link
            className={styles.orbitNode}
            data-newest={model.newest && sameHandle(person.handle, model.newest) ? "true" : undefined}
            data-slot={slots[index]}
            href={accountHref(person.handle)}
            key={person.handle}
          >
            <PersonAvatar className={styles.orbitAvatar} person={person} />
            <span>@{person.handle}</span>
          </Link>
        ))}
        {overflow > 0 ? (
          <span className={styles.orbitNode} data-slot={slots[shown.length]} title={`${overflow} more accounts`}>
            <span className={styles.orbitMore}>+{overflow}</span>
            <span>more</span>
          </span>
        ) : null}
      </div>
      <span className={styles.orbitCaption}>{model.linkedCount} linked source accounts</span>
      {model.sources.length > shown.length ? <details className={styles.sourceList}>
        <summary>View linked sources{model.linkedCount > model.sources.length ? ` (${model.sources.length} of ${model.linkedCount})` : ""}</summary>
        <ul>{model.sources.map((person) => <li key={person.handle}><Link href={accountHref(person.handle)}>@{person.handle}</Link></li>)}</ul>
      </details> : null}
    </>
  );
  return (
    <CardShell
      arrival={arrival}
      actions={<ActionLink href={token.href} mobileLabel="Token" provider="dossier">Open token</ActionLink>}
      anatomy="attention_growth"
      footStart={<span className={styles.chip}>{model.previous} → {model.current} accounts</span>}
      lead={(
        <p className={styles.growthLead}>
          {indefiniteArticle(model.current)} {ordinal(model.current)} account is now talking about{" "}
          <Link className={styles.tickerLink} href={token.href}>{token.ticker}</Link>.
        </p>
      )}
      media={media}
      time={model.time}
      timeAt="head"
      title={(
        <span className={styles.hero}>
          <strong>+{model.added}</strong>
          <span>{breadth} source accounts</span>
        </span>
      )}
    >
      {model.post ? (
        <div className={`${styles.postText} ${styles.entityText}`}>
          <a className={styles.postAuthor} href={model.post.sourceUrl} rel="noopener noreferrer" target="_blank">@{model.post.handle}</a>
          {": "}
          {sourceText(model.post.text, token)}
        </div>
      ) : null}
    </CardShell>
  );
}

function CallerReceiptsCard({ arrival, model }: { arrival: Arrival; model: CallerReceipts }) {
  const shown = model.rows.slice(0, ROW_LIMIT);
  const period = model.days === 7 ? "this week" : `in ${model.days} days`;
  const result = model.hits > 0 ? `${model.hits} hit 2x` : model.best !== null ? `best ${multiple(model.best)}` : "";
  return (
    <CardShell
      arrival={arrival}
      anatomy="caller_receipts"
      avatar={<PersonAvatar className={styles.avatar} person={model.account} />}
      kind={`Caller receipts · ${model.days}d`}
      subtitle={`${model.distinct} ${model.distinct === 1 ? "call" : "calls"} ${period}${result ? ` · ${result}` : ""}`}
      time={model.time}
      timeAt="foot-end"
      title={<Link className={styles.title} data-entity="account" href={accountHref(model.account.handle)}>@{model.account.handle}</Link>}
    >
      <ol className={styles.rows} data-kind="receipts">
        {shown.map((row, index) => {
          const cap = marketCap(row.marketCap);
          const token = (
            <>
              <EntityAvatar className={styles.rowAvatar} imageUrl={row.imageUrl || null} label={initials(row.ticker)} seed={row.seed} shape="circle" />
              <span>{row.ticker}</span>
            </>
          );
          return (
            <li className={styles.row} key={row.key}>
              <span className={styles.rank}>{String(index + 1).padStart(2, "0")}</span>
              {row.href ? <Link className={styles.rowToken} href={row.href}>{token}</Link> : <span className={styles.rowToken}>{token}</span>}
              <span className={styles.rowMeta}>{cap ? `called at ${cap} MC` : ""}</span>
              {row.peak !== null ? (
                <span className={styles.rowValue}>
                  <strong data-tone={row.peak > 1 ? "gain" : undefined}>{multiple(row.peak)}</strong>
                  <small> peak</small>
                </span>
              ) : <span />}
            </li>
          );
        })}
      </ol>
      {model.rows.length > shown.length ? <p className={styles.rowsMore}>+{model.rows.length - shown.length} more</p> : null}
    </CardShell>
  );
}

function StateLadderCard({ arrival, model }: { arrival: Arrival; model: StateLadder }) {
  const { token } = model;
  return (
    <CardShell
      arrival={arrival}
      actions={<ActionLink href={token.href} mobileLabel="Token" provider="dossier">Open token</ActionLink>}
      anatomy="state_ladder"
      avatar={<TokenAvatar className={styles.avatar} token={token} />}
      kind="Attention state"
      subtitle={stageSentence(model, token.ticker)}
      time={model.time}
      title={<Link className={styles.title} href={token.href}>{token.ticker}</Link>}
      variant="state"
    >
      <ol aria-label="Attention stages" className={styles.stages}>
        {STAGES.map((stage) => (
          <li data-active={stage === model.stage ? "true" : undefined} key={stage}>{STAGE_LABELS[stage]}</li>
        ))}
      </ol>
    </CardShell>
  );
}

function FirstCallsDigestCard({ arrival, model }: { arrival: Arrival; model: FirstCallsDigest }) {
  const timeZone = useBrowserTimeZone();
  const count = model.rows.length;
  return (
    <CardShell
      arrival={arrival}
      anatomy="first_calls_digest"
      lead={<p className={styles.lead}>{count === 1 ? "Early call" : "Early calls"}</p>}
      time={model.time}
      timeAt="head"
      title={<strong className={styles.title}>Who saw it first</strong>}
    >
      <ol className={styles.rows} data-kind="digest">
        {model.rows.map((row, index) => {
          const token = (
            <>
              <EntityAvatar className={styles.rowAvatar} imageUrl={row.tokenImageUrl || null} label={initials(row.ticker)} seed={row.seed} shape="circle" />
              <span>{row.ticker}</span>
            </>
          );
          return (
            <li className={styles.row} key={row.key}>
              <span className={styles.rank}>{String(index + 1).padStart(2, "0")}</span>
              <span className={styles.rowPair}>
                {row.handle ? (
                  <Link className={styles.rowAccount} href={accountHref(row.handle)}>
                    <PersonAvatar className={styles.rowAvatar} person={{ handle: row.handle, imageUrl: row.accountImageUrl }} />
                    <span>@{row.handle}</span>
                  </Link>
                ) : <span />}
                <span aria-hidden="true" className={styles.rowArrow}>→</span>
                {row.tokenHref ? <Link className={styles.rowToken} href={row.tokenHref}>{token}</Link> : <span className={styles.rowToken}>{token}</span>}
              </span>
              <span className={styles.digestCallFact}>
                {row.calledMarketCapUsd !== null ? <strong>{marketCap(row.calledMarketCapUsd)} MC</strong> : null}
                {row.calledMarketCapUsd !== null && row.eventAt ? <span aria-hidden="true">·</span> : null}
                {row.sourceUrl && row.eventAt ? <a aria-label={`Call ${dateTime(row.eventAt, timeZone)}`} href={row.sourceUrl} rel="noreferrer" target="_blank">{dateTime(row.eventAt, timeZone)}</a>
                  : row.eventAt ? <span>{dateTime(row.eventAt, timeZone)}</span> : null}
              </span>
              <span className={styles.rowValue}>
                <strong data-tone="gain">+{Math.round((row.multiple - 1) * 100)}%</strong>
                {row.duration ? <small> {row.duration}</small> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </CardShell>
  );
}

function ResearchCard({ arrival, model }: { arrival: Arrival; model: Research }) {
  const { subject } = model;
  const firstSource = model.sources[0];
  return (
    <CardShell
      arrival={arrival}
      actions={model.readHref || model.narrativeHref || model.sourceUrl || firstSource ? (
        <>
          {model.readHref ? <ActionLink href={model.readHref} provider="dossier">Read research</ActionLink> : null}
          {model.narrativeHref ? <ActionLink href={model.narrativeHref} provider="dossier">Open narrative</ActionLink> : null}
          {model.sourceUrl ? <ActionLink href={model.sourceUrl} kind="source" provider="x">Source post</ActionLink> : null}
          {firstSource ? (
            <ActionLink href={firstSource} kind="source" provider={sourceProvider(firstSource)}>
              {model.sources.length} {model.sources.length === 1 ? "source" : "sources"}
            </ActionLink>
          ) : null}
        </>
      ) : undefined}
      anatomy="published_research"
      avatar={<EntityAvatar className={styles.avatar} imageUrl={subject.imageUrl || null} label={initials(subject.label)} seed={subject.seed} shape="circle" />}
      kind="Research"
      time={model.time}
      title={subject.href
        ? <Link className={styles.title} href={subject.href}>{subject.label}</Link>
        : <strong className={styles.title}>{subject.label}</strong>}
    >
      {model.headline ? <h3 className={styles.researchTitle}>{model.headline}</h3> : null}
      {model.body ? <p className={styles.researchBody}>{model.body}</p> : null}
      {model.boundary ? <p className={styles.boundary}><span>What would change this</span>{model.boundary}</p> : null}
    </CardShell>
  );
}

/* ------------------------------------------------------------------ shell */

/**
 * Shared card frame. The top-right corner holds either the kind label or the
 * card time (`timeAt="head"`); otherwise the time sits in the footer, on the
 * left by default or on the right (`foot-end`). A footer renders only when it
 * has something to show.
 */
function CardShell({
  actions,
  anatomy,
  arrival,
  avatar,
  children,
  footStart,
  identityHref,
  kind,
  kindInline = false,
  lead,
  media,
  subtitle,
  time,
  timeAt = "foot-start",
  title,
  variant,
}: {
  actions?: ReactNode;
  anatomy: string;
  arrival: Arrival;
  avatar?: ReactNode;
  children?: ReactNode;
  footStart?: ReactNode;
  identityHref?: string;
  kind?: string;
  kindInline?: boolean;
  lead?: ReactNode;
  media?: ReactNode;
  subtitle?: ReactNode;
  time: string;
  timeAt?: "head" | "foot-start" | "foot-end";
  title: ReactNode;
  variant?: string;
}) {
  const heading = kind && kindInline
    ? <span className={styles.titleLine}>{title}<span className={styles.kindInline}>{kind}</span></span>
    : title;
  const identity = (
    <>
      {avatar}
      <span className={styles.identity}>
        {heading}
        {subtitle ? <span className={styles.subtitle}>{subtitle}</span> : null}
      </span>
    </>
  );
  const corner = timeAt === "head"
    ? <span className={styles.corner}><CardTime value={time} /></span>
    : kind && !kindInline ? <span className={styles.kind}>{kind}</span> : null;
  const footEnd = timeAt === "foot-end" || actions ? (
    <div className={styles.actions}>
      {timeAt === "foot-end" ? <CardTime value={time} /> : null}
      {actions}
    </div>
  ) : null;
  const hasFoot = Boolean(footStart) || timeAt === "foot-start" || Boolean(footEnd);
  return (
    <article
      className={styles.card}
      data-anatomy={anatomy}
      data-arrival={arrival ?? undefined}
      data-feed-event-card={anatomy}
      data-media={media ? "true" : undefined}
      data-variant={variant}
    >
      {media ? <div className={styles.media}>{media}</div> : null}
      <div className={styles.body}>
        <header className={styles.head}>
          {identityHref
            ? <Link className={styles.identityLink} href={identityHref}>{identity}</Link>
            : <div className={styles.identityRow}>{identity}</div>}
          {corner}
        </header>
        {lead}
        {children}
        {hasFoot ? (
          <footer className={styles.foot}>
            {footStart}
            {timeAt === "foot-start" ? <CardTime value={time} /> : null}
            {footEnd}
          </footer>
        ) : null}
      </div>
    </article>
  );
}

function CardTime({ value }: { value: string }) {
  const timeZone = useBrowserTimeZone();
  const [relative, setRelative] = useState("");
  useEffect(() => {
    const update = () => setRelative(relativeTime(value));
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [value]);
  const absolute = absoluteTime(value, timeZone);
  if (!absolute) return null;
  return (
    <time className={styles.time} dateTime={value}>
      {absolute}
      {relative ? <span> · {relative}</span> : null}
    </time>
  );
}

function TokenAvatar({ className, token }: { className: string; token: Token }) {
  return <EntityAvatar className={className} imageUrl={token.imageUrl || null} label={initials(token.ticker)} seed={token.mint} shape="circle" />;
}

function PersonAvatar({ className, person }: { className: string; person: Person }) {
  return (
    <EntityAvatar
      className={className}
      imageUrl={person.imageUrl || null}
      label={initials(person.handle)}
      seed={`account:${person.handle.toLowerCase()}`}
      shape="circle"
    />
  );
}

/* ---------------------------------------------------------------- helpers */

function stageSentence(model: StateLadder, ticker: string): ReactNode {
  const coin = <span className={styles.tickerText}>{ticker}</span>;
  const account = model.handle ? <span className={styles.accountText}>@{model.handle}</span> : null;
  if (model.signal === "first actionable") return <>Attention is warming up around {coin}</>;
  if (model.signal === "independent confirmation") {
    return account ? <>{account} picked up {coin}</> : <>Another account picked up {coin}</>;
  }
  if (model.checkpoint) {
    const measure = model.checkpoint.metric === "market_cap_usd" ? "market cap" : "price";
    return <>At the {model.checkpoint.horizon} check, {coin} {measure} was {multiple(model.checkpoint.multiple)} the original call</>;
  }
  switch (model.stage) {
    case "watch": return <>Attention is forming around {coin}</>;
    case "heating": return account ? <>{account} picked up {coin}</> : <>Attention is accelerating around {coin}</>;
    case "confirmed": return <>More accounts keep talking about {coin}</>;
    case "extended": return <>Attention around {coin} has extended</>;
    default: return null;
  }
}

// Replaces the card's own contract with its ticker and links any other contract.
function sourceText(text: string, token: Token) {
  const escapedMint = token.mint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const compact = text
    .replace(new RegExp(`\\b(?:solana|ethereum|eth|base|bsc)(?::mainnet)?:\\s*${escapedMint}`, "gi"), token.ticker)
    .replace(new RegExp(escapedMint, "gi"), token.ticker);
  const otherMint = /\b(solana|ethereum|eth|base|bsc)(?::mainnet)?:\s*(0x[a-f\d]{40}|[1-9A-HJ-NP-Za-km-z]{32,64})\b/gi;
  const parts: ReactNode[] = [];
  let start = 0;
  const evidencePart = (value: string, index: number) => (
    <span key={`text:${index}`}>
      {/^\s/.test(value) ? " " : null}
      <EvidenceEntityText accounts mints={[{ value: token.mint, chainRef: token.chain }]} text={value} tickers={[token.ticker]} />
      {/\s$/.test(value) ? " " : null}
    </span>
  );
  for (const match of compact.matchAll(otherMint)) {
    const index = match.index ?? 0;
    if (index > start) parts.push(evidencePart(compact.slice(start, index), start));
    const address = match[2];
    const network = match[1].toLowerCase() === "eth" ? "ethereum" : match[1].toLowerCase();
    parts.push(
      <Link className={styles.inlineMint} href={tokenHrefForChain(`${network}:mainnet`, address)} key={`mint:${index}`}>
        {address.slice(0, 6)}…{address.slice(-4)}
      </Link>,
    );
    start = index + match[0].length;
  }
  parts.push(evidencePart(compact.slice(start), start));
  return parts;
}

function tokenOf(subject: JsonObject): Token | null {
  const mint = textValue(subject.address, textValue(subject.key));
  const chain = textValue(subject.chainRef);
  if (!mint || !chain) return null;
  const ticker = textValue(subject.ticker).trim();
  const label = textValue(subject.label).trim();
  return {
    mint,
    chain,
    ticker: ticker ? tickerOf(ticker) : (!["", "Tracked subject", "Token", mint].includes(label)
      ? label : mint.length > 14 ? `${mint.slice(0, 8)}…${mint.slice(-6)}` : mint),
    imageUrl: textValue(subject.imageUrl),
    href: tokenHrefForChain(chain, mint),
  };
}

function tickerOf(value: string) {
  return `$${value.trim().replace(/^\$+/, "")}`;
}

function cleanHandle(value: string) {
  return value.trim().replace(/^x:/i, "").replace(/^@/, "");
}

function sameHandle(left: string, right: string) {
  return left.toLowerCase() === right.toLowerCase();
}

function uniquePeople(people: Person[]) {
  const seen = new Set<string>();
  return people.filter((person) => {
    const key = person.handle.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Two uppercase letters or digits only, so "$E/ACC" reads "EA" and "@ord1nary_fella" reads "OR".
function initials(value: string) {
  const cleaned = value.replace(/[^\p{L}\p{N}]+/gu, "");
  return (cleaned || "?").slice(0, 2).toUpperCase();
}

function accountHref(handle: string) {
  return `/accounts/${encodeURIComponent(cleanHandle(handle))}`;
}

function sourceProvider(href: string) {
  if (/^https?:\/\/(?:t\.me|telegram\.me)\//i.test(href)) return "telegram" as const;
  if (/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i.test(href)) return "x" as const;
  return undefined;
}

function timeValue(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function latestOf(values: string[]) {
  let latest = "";
  let latestAt = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > latestAt) {
      latest = value;
      latestAt = parsed;
    }
  }
  return latest;
}

function sameMinute(left: string, right: string) {
  const leftAt = Date.parse(left);
  const rightAt = Date.parse(right);
  return !Number.isFinite(leftAt) || !Number.isFinite(rightAt) || Math.abs(leftAt - rightAt) <= 60_000;
}

function byMarketCapThenTime(left: Caller, right: Caller) {
  if (left.marketCap !== right.marketCap) {
    if (left.marketCap === null) return 1;
    if (right.marketCap === null) return -1;
    return left.marketCap - right.marketCap;
  }
  return timeValue(left.firstAt) - timeValue(right.firstAt);
}

// "A 4th account", "An 8th account", "An 11th account".
function indefiniteArticle(value: number) {
  let leading = Math.max(1, Math.trunc(value));
  while (leading >= 1000) leading = Math.floor(leading / 1000);
  const vowel = leading === 8 || leading === 11 || leading === 18 || (leading >= 80 && leading <= 89) || (leading >= 800 && leading <= 899);
  return vowel ? "An" : "A";
}

function ordinal(value: number) {
  const whole = Math.max(1, Math.trunc(value));
  const mod100 = whole % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : whole % 10 === 1 ? "st" : whole % 10 === 2 ? "nd" : whole % 10 === 3 ? "rd" : "th";
  return `${whole}${suffix}`;
}

// Same compact money format as the social card.
function marketCap(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "";
  const magnitude = Math.abs(value);
  const scales: Array<[number, string]> = [[1_000_000_000_000, "T"], [1_000_000_000, "B"], [1_000_000, "M"], [1_000, "K"]];
  const [divisor, suffix] = scales.find(([threshold]) => magnitude >= threshold) ?? [1, ""];
  const scaled = magnitude / divisor;
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${value < 0 ? "-$" : "$"}${scaled.toFixed(digits).replace(/\.0+$|(?<=\.[0-9])0$/, "")}${suffix}`;
}

function multiple(value: number) {
  return `${value.toFixed(2)}x`;
}

function elapsed(from: string, to: string) {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "";
  const minutes = Math.max(1, Math.round((end - start) / 60_000));
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `in ${hours}h ${minutes % 60}m` : `in ${hours}h`;
  return hours % 24 ? `in ${Math.floor(hours / 24)}d ${hours % 24}h` : `in ${Math.floor(hours / 24)}d`;
}

// Same absolute format as the social card footer ("Sep 26, 01:51 PM").
function absoluteTime(value: string, timeZone: string) {
  const parsed = new Date(value);
  if (!value || Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone }).format(parsed);
}

// Caller ladder date with time ("Sep 21, 12:50 AM").
function dateTime(value: string, timeZone: string) {
  const parsed = new Date(value);
  if (!value || Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone }).format(parsed);
}

// Same relative format as the Feed header ("2h ago").
function relativeTime(value: string) {
  const timestamp = value ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(timestamp)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}
