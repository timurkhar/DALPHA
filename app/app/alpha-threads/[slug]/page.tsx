import {
  ClockIcon,
  WaveformIcon,
  ShieldCheckIcon,
  TrendUpIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { Boxes } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";
import { ResearchBrowserTime } from "@/components/research-browser-time";
import { ResearchStream } from "@/components/research-stream";
import { publicApiFetchOrNull, publicApiFetchResult } from "@/lib/api";
import { researchRouteId } from "@/lib/research-presentation";
import {
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
  type PublicCollection,
} from "@/lib/contracts";

import styles from "../alpha-threads.module.css";
import { StoryStatePanel } from "../story-state-panel";

export const revalidate = 15;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = (await params).slug;
  if (slug.startsWith("research-")) return { title: "Research thread" };
  const label = decodeURIComponent(slug).replaceAll("-", " ").slice(0, 100);
  return { title: label || "Alpha Thread" };
}

type AlphaStoryDetail = {
  contract: string;
  schemaVersion: number;
  availability: string;
  item: JsonObject;
};

export default async function AlphaThreadDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (slug.startsWith("research-")) {
    const itemId = researchRouteId(slug.slice(9));
    if (!itemId) notFound();
    return <ResearchStream view="threads" itemId={itemId} />;
  }
  const [result, fallbackCollection] = await Promise.all([
    publicApiFetchResult<AlphaStoryDetail>(
      `/api/public/v1/alpha-stories/${encodeURIComponent(slug)}`,
      { revalidateSeconds: 15, timeoutMs: 10_000, protectedResearch: true },
    ),
    publicApiFetchOrNull<PublicCollection>(
      "/api/public/v1/alpha-stories?limit=100",
      { revalidateSeconds: 15, timeoutMs: 10_000, protectedResearch: true },
    ),
  ]);
  const fallbackItem = fallbackCollection?.items.find((candidate) => textValue(candidate.slug) === slug) ?? null;
  const item = result.state === "ok" ? result.data.item : fallbackItem;
  if (!item && result.state === "not-found") notFound();
  if (!item) {
    return (
      <div className={`page-content ${styles.page}`}>
        <section className={styles.empty}>
          <span className={styles.emptySignal} aria-hidden="true"><i /><i /><i /></span>
          <div><strong>Alpha Thread is temporarily unavailable</strong><p>The story list is still available while this history view reconnects.</p></div>
          <Link href="/alpha-threads">Return to Alpha Threads</Link>
        </section>
      </div>
    );
  }

  const detailAvailable = result.state === "ok";
  const root = objectValue(item.root);
  const social = objectValue(item.social);
  const metadata = objectValue(item.metadata);
  const market = objectValue(item.market);
  const onchain = objectValue(item.onchain);
  const horizons = objectArray(item.horizons);
  const episodes = objectArray(item.episodes);
  const attentionCurve = objectArray(item.attentionCurve);
  const history = objectValue(item.history);
  const transitions = objectArray(history.transitions);
  const decision = objectValue(item.decision);
  const decisionTier = textValue(decision.tier, "observe");
  const decisionReasons = stringArray(decision.reasonCodes);
  const trace = objectValue(item.decisionTrace);
  const traceFacts = objectArray(trace.facts);
  const traceFilters = objectArray(trace.filters);
  const traceScore = objectValue(trace.score);
  const scoreComponents = objectValue(traceScore.components);
  const evidenceRefs = stringArray(trace.evidenceRefs).length
    ? stringArray(trace.evidenceRefs)
    : stringArray(item.evidenceRefs);
  const nextLevelRequirements = stringArray(trace.nextLevelRequirements);
  const title = textValue(item.title, textValue(root.label, "Alpha Story"));
  const state = textValue(item.state, "seed");
  const sources = numberValue(social.independent_source_count) ?? 0;
  const confidence = numberValue(item.confidence) ?? numberValue(objectValue(decision.metrics).confidence);
  const latestEpisode = episodes.at(-1);
  const leadSummary = latestEpisode
    ? textValue(latestEpisode.changedInterpretation, textValue(item.summary))
    : textValue(item.summary, "DALPHA is accumulating evidence around this story.");

  return (
    <div className={`page-content ${styles.page}`}>
      <Link className={`link-pill ${styles.backLink}`} href="/alpha-threads">All Alpha Threads</Link>

      <section className={styles.detailHero}>
        <StoryStatePanel
          confidence={confidence}
          kind={textValue(root.type, "story")}
          marketAvailable={market.available === true}
          reference={`STATE v${numberValue(item.stateVersion) ?? 1}`}
          sources={sources}
          state={stateLabel(state)}
          variant="detail"
        />
        <div className={styles.detailLead}>
          <div className={styles.detailTopline}>
            <span><TrendUpIcon size={13} weight="light" aria-hidden="true" /> {tierLabel(decisionTier)}</span>
          </div>
          <h1>{title}</h1>
          <p>{leadSummary}</p>
          <div className={styles.detailTiming}>
            <span><ClockIcon size={13} weight="light" aria-hidden="true" /> First seen <ResearchBrowserTime value={textValue(item.firstObservedAt)} /></span>
            <span>Latest evidence <ResearchBrowserTime value={textValue(item.dataAsOf)} /></span>
          </div>
        </div>
      </section>

      {!detailAvailable ? (
        <div className={styles.historyNotice} role="status">
          <ClockIcon size={14} weight="light" aria-hidden="true" />
          <span>The current story is available. Its extended horizon history is reconnecting, so this view is using the latest complete summary.</span>
        </div>
      ) : null}

      <AttentionCurve points={attentionCurve} />

      {episodes.length ? (
        <section className={styles.episodeThread} aria-label="Living thesis episodes">
          <header className={styles.sectionHead}>
            <div><span>Living thesis</span><strong>What changed in DALPHA&apos;s interpretation</strong></div>
            <small>{episodes.length} reviewed {episodes.length === 1 ? "episode" : "episodes"}</small>
          </header>
          <ol>
            {episodes.map((episode, index) => (
              <li data-relation={textValue(episode.relation, "continues")} key={textValue(episode.episodeId, String(index))}>
                <div className={styles.episodeRail}><i aria-hidden="true" /><span>{relationLabel(textValue(episode.relation, "continues"))}</span></div>
                <article>
                  <p>{textValue(episode.newObservation, "New evidence entered the story.")}</p>
                  <strong>{textValue(episode.changedInterpretation, "The thesis is still being reviewed.")}</strong>
                  {textValue(episode.connection) ? <p>Connection: {textValue(episode.connection)}</p> : null}
                  {textValue(episode.uncertainty) ? <small>Still uncertain: {textValue(episode.uncertainty)}</small> : null}
                  <ResearchBrowserTime value={textValue(episode.observedAt)} />
                </article>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className={styles.evidenceSnapshot} aria-label="Story evidence snapshot">
        <Evidence icon={<UsersThreeIcon size={15} weight="light" aria-hidden="true" />} label="Independent sources" value={String(sources)} />
        <Evidence icon={<ShieldCheckIcon size={15} weight="light" aria-hidden="true" />} label="Confidence" value={formatConfidence(confidence)} />
        <Evidence icon={<WaveformIcon size={15} weight="light" aria-hidden="true" />} label="Market response" value={marketResponse(market)} />
        <Evidence icon={<Boxes size={15} aria-hidden="true" />} label="Deep on-chain" value={onchain.confirmed === true ? "Confirmed" : "Optional"} />
        <Evidence icon={<ClockIcon size={15} weight="light" aria-hidden="true" />} label="Data as of" value={<ResearchBrowserTime value={textValue(item.dataAsOf)} />} />
      </section>

      <section className={styles.chronology}>
        <header className={styles.sectionHead}>
          <div><span>Signal chronology</span><strong>How the story changed across time</strong></div>
          <small>{horizons.length ? `${horizons.length} measured horizons` : "Current lifecycle"}</small>
        </header>
        {horizons.length ? (
          <ol className={styles.horizonTimeline}>
            {horizons.map((horizon, index) => (
              <li key={textValue(horizon.label, String(numberValue(horizon.minutes) ?? index))}>
                <div><i aria-hidden="true" /><span>{textValue(horizon.label, "horizon")}</span></div>
                <strong>{stateLabel(textValue(horizon.state, "seed"))}</strong>
                <small><ResearchBrowserTime value={textValue(horizon.dataAsOf)} /></small>
              </li>
            ))}
          </ol>
        ) : (
          <ol className={styles.horizonTimeline}>
            <LifecyclePoint label="First observed" state="Captured" value={textValue(item.firstObservedAt)} />
            <LifecyclePoint label="Material change" state={stateLabel(state)} value={textValue(item.eventAt)} />
            <LifecyclePoint label="Latest evidence" state={detailAvailable ? "Current" : "Summary"} value={textValue(item.dataAsOf)} />
          </ol>
        )}
      </section>

      <section className={styles.storyRead}>
        <div className={styles.storyReadLead}>
          <span>Why this story matters now</span>
          <h2>{stringArray(item.whyNow)[0] || productReason(decisionTier, state, sources)}</h2>
          <p>{textValue(item.summary)}</p>
        </div>
        <div className={styles.storyReadGrid}>
          <InsightCard title="What supports it" values={supportingEvidence(social, metadata, market, onchain)} />
          <InsightCard title="What could weaken it" values={stringArray(item.risks)} fallback="No explicit invalidating evidence is recorded yet." />
          <InsightCard title="What to watch next" values={stringArray(item.watchNext)} fallback="DALPHA is waiting for another independent source or a material state change." />
          <InsightCard title="Invalidation" values={stringArray(item.invalidationConditions)} fallback="No public invalidation condition is stored for this version." />
        </div>
      </section>

      {transitions.length ? (
        <section className={styles.transitionHistory}>
          <header><span>Material changes</span><strong>{transitions.length} recorded</strong></header>
          <ol>
            {transitions.map((transition, index) => (
              <li key={textValue(transition.transitionKey, String(index))}>
                <i aria-hidden="true" />
                <div><strong>{stateLabel(textValue(transition.fromState, "seed"))} → {stateLabel(textValue(transition.toState, "seed"))}</strong><p>{reasonSentence(stringArray(transition.reasonCodes))}</p></div>
                <ResearchBrowserTime value={textValue(transition.occurredAt)} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <details className={styles.technical}>
        <summary>
          <span><ShieldCheckIcon size={15} weight="light" aria-hidden="true" /> Technical evidence &amp; tier logic</span>
          <small>Open raw measurements, gates and source references</small>
        </summary>
        <div className={styles.technicalBody}>
          <header>
            <div><h2>Why DALPHA highlighted this story</h2></div>
            <strong>{(numberValue(item.score) ?? 0).toFixed(1)} score · {(numberValue(item.materiality) ?? 0).toFixed(1)} materiality</strong>
          </header>
          <p className={styles.traceNotice}>Structured evidence and gate outcomes only; hidden model reasoning is not exposed.</p>
          <div className={styles.technicalGrid}>
            <TechnicalSection title="Why this tier">
              {decisionReasons.length ? <ul>{decisionReasons.map((reason) => <li key={reason}>{reasonLabel(reason)}</li>)}</ul> : <p>All current review gates passed.</p>}
            </TechnicalSection>
            <TechnicalSection title={`Evidence references · ${evidenceRefs.length}`}>
              {evidenceRefs.length ? <ul className={styles.traceRefs}>{evidenceRefs.map((reference) => <li key={reference}>{reference}</li>)}</ul> : <p>No bounded evidence references recorded.</p>}
            </TechnicalSection>
            <TechnicalSection title={`Extracted facts · ${traceFacts.length}`}>
              <dl className={styles.traceFacts}>{traceFacts.map((fact) => <div key={`${textValue(fact.sourceLayer)}:${textValue(fact.key)}`}><dt>{textValue(fact.key).replaceAll("_", " ")}</dt><dd>{displayTraceValue(fact.value)}</dd></div>)}</dl>
            </TechnicalSection>
            <TechnicalSection title="Score components">
              <dl className={styles.traceFacts}>{Object.entries(scoreComponents).map(([key, value]) => <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{displayTraceValue(value)}</dd></div>)}</dl>
            </TechnicalSection>
          </div>
          <div className={styles.filterTrace}>
            <span>Evidence gates</span>
            <div>{traceFilters.map((filter) => <article data-status={textValue(filter.status, "failed")} key={textValue(filter.key)}><strong>{textValue(filter.key).replaceAll("_", " ")}</strong><span>{textValue(filter.status, "failed")}</span><small>actual {displayTraceValue(filter.actual)} · required {displayTraceValue(filter.required)}</small></article>)}</div>
          </div>
          <div className={styles.nextLevel}>
            <span>Needed for the next level</span>
            {nextLevelRequirements.length ? <ol>{nextLevelRequirements.map((requirement, index) => <li key={`${requirement}:${index}`}>{requirement}</li>)}</ol> : <p>All current review gates passed; monitor persistence and invalidation.</p>}
          </div>
        </div>
      </details>

      <div className={styles.detailFooter}>
        <Link className="link-pill" href="/alpha-threads">Back to all stories</Link>
        <span>Bounded public evidence · no trade recommendation</span>
      </div>
      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / DURABLE STORY THREAD" />
    </div>
  );
}

function Evidence({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return <div>{icon}<span>{label}</span><strong>{value}</strong></div>;
}

function LifecyclePoint({ label, state, value }: { label: string; state: string; value: string }) {
  return <li><div><i aria-hidden="true" /><span>{label}</span></div><strong>{state}</strong><small><ResearchBrowserTime value={value} /></small></li>;
}

function InsightCard({ fallback, title, values }: { fallback?: string; title: string; values: string[] }) {
  return <article><span>{title}</span>{values.length ? <ul>{values.slice(0, 4).map((value, index) => <li key={`${value}:${index}`}>{value}</li>)}</ul> : <p>{fallback || "No public evidence recorded."}</p>}</article>;
}

function TechnicalSection({ children, title }: { children: ReactNode; title: string }) {
  return <section><span>{title}</span>{children}</section>;
}

function AttentionCurve({ points }: { points: JsonObject[] }) {
  const measured = points
    .map((point) => ({
      bucket: numberValue(point.bucketMinutes),
      at: textValue(point.bucketAt),
      value: numberValue(point.attentionIndex),
      actors: numberValue(point.independentActors),
      newInformationRate: numberValue(point.newInformationRate),
    }))
    .filter((point) => point.bucket !== null && point.value !== null && Boolean(point.at));
  if (!measured.length) return null;
  const finest = Math.min(...measured.map((point) => point.bucket as number));
  const series = measured
    .filter((point) => point.bucket === finest)
    .sort((left, right) => new Date(left.at).valueOf() - new Date(right.at).valueOf())
    .slice(-48);
  const width = 100;
  const height = 40;
  const polyline = series.map((point, index) => {
    const x = series.length === 1 ? width / 2 : (index / (series.length - 1)) * width;
    const y = height - ((point.value as number) / 100) * (height - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");
  const latest = series.at(-1)!;
  const peak = Math.max(...series.map((point) => point.value as number));
  const start = series[0];
  const direction = (latest.value as number) - (start.value as number);

  return (
    <section className={styles.attentionCurve} aria-label="Attention over time">
      <header className={styles.sectionHead}>
        <div><span>Attention over time</span><strong>{direction > 2 ? "Attention is building" : direction < -2 ? "Attention is cooling" : "Attention is holding"}</strong></div>
        <small>{finest}m observations · market is overlay only</small>
      </header>
      <div className={styles.attentionPlot}>
        <svg role="img" aria-label={`Attention index, latest ${(latest.value as number).toFixed(0)} out of 100`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
          <line x1="0" x2="100" y1="20" y2="20" />
          <polyline points={polyline} />
        </svg>
        <dl>
          <div><dt>Latest</dt><dd>{(latest.value as number).toFixed(0)}</dd></div>
          <div><dt>Peak</dt><dd>{peak.toFixed(0)}</dd></div>
          <div><dt>Actors</dt><dd>{latest.actors ?? 0}</dd></div>
          <div><dt>New information</dt><dd>{formatPercent(latest.newInformationRate)}</dd></div>
        </dl>
      </div>
    </section>
  );
}

function supportingEvidence(social: JsonObject, metadata: JsonObject, market: JsonObject, onchain: JsonObject) {
  const values = [
    `${numberValue(social.independent_source_count) ?? 0} independent source groups are linked to the story.`,
    `${numberValue(metadata.confirmed_relation_count) ?? 0} metadata connections are confirmed.`,
    `${numberValue(metadata.token_count) ?? 0} exact tokens are resolved.`,
    market.available === true ? `Market response is measured (${marketResponse(market)}).` : "Market response has not been measured yet.",
    onchain.confirmed === true ? "Deep wallet, holder or flow evidence also confirms the story." : "Deep on-chain evidence is optional and does not block this thread.",
  ];
  return values;
}

function productReason(tier: string, state: string, sources: number) {
  if (tier === "confirmed") return "Independent social, identity, market and deep on-chain evidence support the same story.";
  if (tier === "watch") return "The story is strengthening and approaching a higher evidence tier.";
  if (sources <= 1) return "The first source is only a candidate; this thread appears publicly after stronger cross-layer evidence arrives.";
  return `The story remains ${stateLabel(state).toLowerCase()} while DALPHA waits for a stronger cross-domain signal.`;
}

function marketResponse(market: JsonObject) {
  if (market.available !== true) return "Waiting";
  const current = numberValue(market.current_multiple);
  const peak = numberValue(market.peak_multiple);
  if (current !== null && peak !== null) return `${current.toFixed(2)}x now · ${peak.toFixed(2)}x peak`;
  return "Measured";
}

function tierLabel(tier: string) {
  if (tier === "confirmed") return "Confirmed intelligence";
  if (tier === "watch") return "Watch closely";
  if (tier === "hold") return "Early evidence";
  return "Observation";
}

function stateLabel(state: string) {
  const value = state.toLowerCase();
  if (value.includes("accelerat")) return "Accelerating";
  if (value.includes("confirm")) return "Confirmed";
  if (value.includes("cool")) return "Cooling";
  if (value.includes("contest")) return "Contested";
  if (value.includes("resum")) return "Resuming";
  if (value.includes("form")) return "Forming";
  if (value === "initial") return "Initial";
  return "Seed";
}

function relationLabel(relation: string) {
  const labels: Record<string, string> = {
    root: "Thesis begins",
    continues: "Developing",
    confirms: "Confirmed",
    expands: "Expands",
    branches: "New branch",
    repeats: "No new information",
    contradicts: "Contradiction",
    revives: "Revived",
  };
  return labels[relation] ?? "Developing";
}

function reasonSentence(reasons: string[]) {
  return reasons.length ? reasons.map(reasonLabel).join(" · ") : "Material evidence changed.";
}

function reasonLabel(reason: string) {
  const labels: Record<string, string> = {
    confidence_below_review: "confidence below review level",
    confidence_unavailable: "confidence unavailable",
    critical_media_pending: "critical media evidence pending",
    contested_evidence: "evidence is contested",
    evidence_stale_or_unknown: "evidence is stale or freshness is unknown",
    insufficient_independent_sources: "needs more independent sources",
    metadata_confirmation_pending: "metadata confirmation pending",
    onchain_confirmation_pending: "on-chain confirmation pending",
    score_below_review: "deterministic score below review level",
    state_seed_not_reviewable: "story is still at seed stage",
    state_cooling_not_reviewable: "attention is cooling",
    state_faded_not_reviewable: "attention has faded",
    synthesis_pending: "Brain editorial is pending",
    synthesis_invalid: "Brain editorial failed its schema check",
  };
  return labels[reason] ?? reason.replaceAll("_", " ");
}

function formatConfidence(value: number | null) {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function formatPercent(value: number | null) {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function displayTraceValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "unknown";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(2);
  return String(value);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}

function objectArray(value: unknown): JsonObject[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonObject => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
}
