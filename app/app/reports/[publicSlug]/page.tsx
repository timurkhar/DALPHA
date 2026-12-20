import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { ResearchBrowserTime, ResearchBrowserTimeRange } from "@/components/research-browser-time";
import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";
import { researchRouteId } from "@/lib/research-presentation";
import { ResearchStream } from "@/components/research-stream";
import { publicApiFetchResult } from "@/lib/api";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import {
  humanizeJournalObservation,
  journalEntityName,
  journalReadPresentation,
} from "@/lib/journal-brain-presentation";
import { cleanPublicBrainNarrative as cleanNarrative } from "@/lib/public-brain-text";

import styles from "../brain-journal.module.css";

const JOURNAL_ROUTE = "/journal-brain";

export const metadata: Metadata = { title: "Journal evidence" };

export default async function ReportPage({ params }: { params: Promise<{ publicSlug: string }> }) {
  const { publicSlug } = await params;
  if (publicSlug.startsWith("research-")) {
    const itemId = researchRouteId(publicSlug.slice(9));
    if (!itemId) notFound();
    return <ResearchStream view="journal" itemId={itemId} />;
  }
  const result = await publicApiFetchResult<JsonObject>(
    `/api/public/v1/reports/${encodeURIComponent(publicSlug)}`,
  );
  if (result.state === "not-found") notFound();
  if (result.state === "unavailable") return <ReportUnavailable publicSlug={publicSlug} />;
  const entry = objectValue(result.data.entry);
  return Object.keys(entry).length
    ? <BrainJournalEntry payload={result.data} entry={entry} />
    : <PublishedStudy payload={result.data} />;
}

function BrainJournalEntry({ payload, entry }: { payload: JsonObject; entry: JsonObject }) {
  const cycle = objectValue(entry.cycle);
  const interpretation = objectValue(entry.interpretation);
  const mood = objectValue(interpretation.mood);
  const metrics = objectValue(entry.metrics);
  const sourceManifest = objectValue(entry.sourceManifest);
  const state = objectValue(payload.state);
  const entities = arrayValue(entry.entities);
  const observations = arrayValue(entry.observations);
  const handles = arrayValue(entry.handles);
  const evidence = arrayValue(entry.evidence);
  const entryNumber = numberValue(entry.entryNumber) ?? 0;
  const startAt = textValue(cycle.startAt);
  const endAt = textValue(cycle.endAt);
  const read = journalReadPresentation(entry);

  return (
    <div className={`page-content ${styles.detailPage}`}>
      <Link className={styles.detailBack} href={JOURNAL_ROUTE}>Back to Journal Brain</Link>
      <section className={styles.detailEntry}>
        <JournalTimeRail endAt={endAt} startAt={startAt} />
        <article className={styles.detailCard}>
          <header className={styles.detailHeader}>
            <div>
              <span>CONTINUOUS MONITOR · {read.eyebrow.toUpperCase()}</span>
              <h1>Brain window N°{String(entryNumber).padStart(4, "0")}</h1>
              <p><ResearchBrowserTimeRange end={endAt} start={startAt} /></p>
            </div>
            <span className={styles.detailStatus} data-read-kind={read.kind}>
              <i aria-hidden="true" />
              {read.statusLabel}
            </span>
          </header>

          <div className={styles.detailMetrics} aria-label="Window evidence summary">
            <span><strong>{numberValue(metrics.evidenceItems) ?? 0}</strong> source items</span>
            <span><strong>{numberValue(metrics.independentEvidence) ?? 0}</strong> independent</span>
            <span><strong>{entities.length}</strong> resolved objects</span>
            <span><strong>{observations.length}</strong> recorded facts</span>
            <span>analyzed <ResearchBrowserTime value={textValue(entry.analyzedAt)} /></span>
          </div>

          <div className={styles.reasoningBoundary}>
            <strong>Public read</strong>
            <span>
              DALPHA separates the public read from the evidence that produced it.
              Raw prompts and private reasoning stay outside the product.
            </span>
          </div>

          <section className={styles.primaryRead} data-read-kind={read.kind}>
            <span className={styles.sectionLabel}>{read.eyebrow.toUpperCase()}</span>
            <h2>{read.title}</h2>
            {read.summary !== read.title ? <p>{read.summary}</p> : null}
            <div className={styles.readContext}>
              <span><strong>What changed:</strong> {read.change}</span>
              <span><strong>What would change this:</strong> {read.boundary}</span>
              {read.interpreted && textValue(mood.label) ? (
                <span><strong>Read:</strong> {humanizeSentence(textValue(mood.label))}</span>
              ) : null}
              {read.interpreted && textValue(mood.reasoning) ? (
                <span>{cleanNarrative(textValue(mood.reasoning))}</span>
              ) : null}
            </div>
          </section>

          <EvidenceLedger entities={entities} handles={handles} observations={observations} />

          <section className={styles.detailSection}>
            <header>
              <h2>Evidence timeline</h2>
              <span>{evidence.length} canonical source{evidence.length === 1 ? "" : "s"}</span>
            </header>
            <EvidenceTimeline items={evidence} />
          </section>

          <details className={styles.provenance}>
            <summary>
              <strong>Cycle provenance</strong>
              <span>Five-minute evidence cycle · Source manifest</span>
            </summary>
            <dl className={styles.provenanceRows}>
              <ProvenanceRow label="Window" value={<ResearchBrowserTimeRange
                start={textValue(sourceManifest.windowStartAt, startAt)}
                end={textValue(sourceManifest.windowEndAt, endAt)}
              />} />
              <ProvenanceRow label="Duration" value={`${numberValue(cycle.durationMinutes) ?? 5} minutes`} />
              <ProvenanceRow label="Analyzed" value={<ResearchBrowserTime value={textValue(entry.analyzedAt)} />} />
              <ProvenanceRow label="Review state" value={humanizeSentence(textValue(entry.reviewState, "automatic"))} />
              <ProvenanceRow label="X posts" value={String(numberValue(sourceManifest.xPostCount) ?? 0)} />
              <ProvenanceRow label="Telegram messages" value={String(numberValue(sourceManifest.telegramMessageCount) ?? 0)} />
              <ProvenanceRow label="Repeated evidence" value={String(numberValue(metrics.repeatedEvidence) ?? 0)} />
              <ProvenanceRow
                label="Freshness"
                value={humanizeSentence(textValue(state.freshness, "unknown"))}
              />
            </dl>
          </details>
        </article>
      </section>
      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / JOURNAL BRAIN / EVIDENCE TRACE" />
    </div>
  );
}

function EvidenceLedger({
  entities,
  handles,
  observations,
}: {
  entities: JsonObject[];
  handles: JsonObject[];
  observations: JsonObject[];
}) {
  const hasItems = entities.length || handles.length || observations.length;
  return (
    <section className={styles.detailSection}>
      <header>
        <h2>Evidence ledger</h2>
        <span>{entities.length + handles.length + observations.length} linked records</span>
      </header>
      {hasItems ? (
        <>
          {entities.length ? (
            <div className={styles.ledgerGroup}>
              <h3>Resolved objects</h3>
              {entities.map((entity, index) => {
                const object = objectValue(entity.object);
                const href = textValue(object.href);
                const title = journalEntityName(entity) || "Observed entity";
                return (
                  <div className={styles.ledgerRow} key={textValue(entity.key) || index}>
                    <div className={styles.ledgerIdentity}>
                      <span>{humanize(textValue(object.kind, "entity"))}</span>
                      {href ? <Link href={href}>{title}</Link> : <strong>{title}</strong>}
                      <small>{stageLabel(textValue(entity.stage, "observed"))}</small>
                    </div>
                    <p>{cleanNarrative(textValue(entity.summary))}</p>
                    {href ? <Link href={href}>Open dossier</Link> : <small>{numberValue(entity.evidenceCount) ?? 0} refs</small>}
                  </div>
                );
              })}
            </div>
          ) : null}

          {observations.length ? (
            <div className={styles.ledgerGroup}>
              <h3>Signal notes</h3>
              {observations.map((observation, index) => (
                <div className={styles.ledgerRow} key={textValue(observation.key) || index}>
                  <div className={styles.ledgerIdentity}>
                    <span>RECORDED CONTEXT</span>
                    <strong>{observationTitle(textValue(observation.type))}</strong>
                  </div>
                  <p>{humanizeJournalObservation(textValue(observation.summary))}</p>
                  <small>{numberValue(observation.evidenceCount) ?? 0} refs</small>
                </div>
              ))}
            </div>
          ) : null}

          {handles.length ? (
            <div className={styles.ledgerGroup}>
              <h3>Accounts in this window</h3>
              {handles.map((handle, index) => {
                const href = textValue(handle.href);
                const account = `@${textValue(handle.handle, "source")}`;
                return (
                  <div className={styles.ledgerRow} key={textValue(handle.handle) || index}>
                    <div className={styles.ledgerIdentity}>
                      <span>{humanize(textValue(handle.role, "source"))}</span>
                      {href ? <Link href={href}>{account}</Link> : <strong>{account}</strong>}
                    </div>
                    <p>{cleanNarrative(textValue(handle.summary))}</p>
                    {href ? <Link href={href}>Account</Link> : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </>
      ) : <p className={styles.emptyInline}>No separate evidence record was extracted from this cycle.</p>}
    </section>
  );
}

function EvidenceTimeline({ items }: { items: JsonObject[] }) {
  return items.length ? (
    <div className={styles.sourceList}>
      {items.map((item, index) => {
        const authorHref = textValue(item.authorHref);
        const sourceUrl = textValue(item.sourceUrl);
        const author = `@${textValue(item.author, "source")}`;
        const eventAt = textValue(item.eventAt);
        const tickers = arrayValueFromStrings(item.tickers);
        const mints = arrayValueFromStrings(item.mints);
        return (
          <article className={styles.sourceEvent} key={textValue(item.key) || index}>
            <aside className={styles.sourceTime}>
              <ResearchBrowserTime format="clock-seconds" value={eventAt} />
              <span><ResearchBrowserTime format="date" value={eventAt} /></span>
              <i aria-hidden="true" />
            </aside>
            <div className={styles.sourceBody}>
              <header>
                {authorHref ? <Link href={authorHref}>{author}</Link> : <strong>{author}</strong>}
                <span className={styles.sourceClass}>
                  {sourceClassLabel(textValue(item.platform), textValue(item.evidenceClass))}
                </span>
              </header>
              <p className={styles.sourceText}>{renderSourceText(item, tickers, mints)}</p>
              <div className={styles.sourceActions}>
                {sourceUrl ? <a href={sourceUrl} rel="noreferrer" target="_blank">Post</a> : null}
                {tickers.map((ticker) => (
                  <Link data-kind="token" href={`/ticker/${encodeURIComponent(ticker)}`} key={`ticker-${ticker}`}>
                    ${ticker}
                  </Link>
                ))}
                {mints.map((mint) => (
                  <Link
                    data-kind="token"
                    href={`/tokens/${encodeURIComponent(mint)}?view=agent`}
                    key={`mint-${mint}`}
                  >
                    {compact(mint)}
                  </Link>
                ))}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  ) : <p className={styles.emptyInline}>No public source card is available for this stored cycle.</p>;
}

function PublishedStudy({ payload }: { payload: JsonObject }) {
  const release = objectValue(payload.release);
  const report = objectValue(payload.report);
  const zone = objectValue(report.zone);
  const state = objectValue(payload.state);
  const timeline = arrayValue(payload.timeline);
  const startAt = textValue(zone.startAt, textValue(release.publishedAt));
  const endAt = textValue(zone.endAt, startAt);

  return (
    <div className={`page-content ${styles.detailPage}`}>
      <Link className={styles.detailBack} href={JOURNAL_ROUTE}>Back to Journal Brain</Link>
      <section className={styles.detailEntry}>
        <JournalTimeRail endAt={endAt} startAt={startAt} />
        <article className={styles.detailCard}>
          <header className={styles.detailHeader}>
            <div>
              <span>REVIEWED PUBLICATION</span>
              <h1>{textValue(report.title, "Published DALPHA study")}</h1>
              <p>Published <ResearchBrowserTime value={textValue(release.publishedAt)} /></p>
            </div>
            <span className={styles.detailStatus}>
              <i aria-hidden="true" />
              {stateLabel(textValue(state.coverage), textValue(payload.availability))}
            </span>
          </header>

          <section className={styles.primaryRead}>
            <span className={styles.sectionLabel}>CURRENT ASSESSMENT</span>
            <p>{cleanNarrative(textValue(report.summary, "No public summary is available."))}</p>
          </section>

          <section className={styles.detailSection}>
            <header><h2>Research timeline</h2><span>{timeline.length} events</span></header>
            <ResearchTimeline items={timeline} />
          </section>

          <section className={styles.detailSection}>
            <header><h2>Decision boundary</h2><span>Reviewed study</span></header>
            <p className={styles.emptyInline}>
              {cleanNarrative(textValue(report.invalidationRule, "No invalidation rule was published."))}
            </p>
          </section>

          <details className={styles.provenance}>
            <summary><strong>Study provenance</strong><span>Research zone · measured context</span></summary>
            <dl className={styles.provenanceRows}>
              <ObjectRows value={zone} />
              <ObjectRows value={objectValue(report.outcome)} />
              <ObjectRows value={objectValue(report.object)} />
            </dl>
          </details>
        </article>
      </section>
      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / JOURNAL BRAIN / REVIEWED STUDY" />
    </div>
  );
}

function ResearchTimeline({ items }: { items: JsonObject[] }) {
  return items.length ? (
    <div className={styles.sourceList}>
      {items.map((item, index) => {
        const eventAt = textValue(item.eventAt);
        return (
          <article className={styles.sourceEvent} key={textValue(item.key) || index}>
            <aside className={styles.sourceTime}>
              <ResearchBrowserTime format="clock-seconds" value={eventAt} />
              <span><ResearchBrowserTime format="date" value={eventAt} /></span>
              <i aria-hidden="true" />
            </aside>
            <div className={styles.sourceBody}>
              <header>
                <strong>{textValue(item.title, "Research event")}</strong>
                <span className={styles.sourceClass}>{humanize(textValue(item.kind, "evidence"))}</span>
              </header>
              <p className={styles.sourceText}>{cleanNarrative(textValue(item.summary, "Published evidence state changed."))}</p>
            </div>
          </article>
        );
      })}
    </div>
  ) : <p className={styles.emptyInline}>No public timeline event is available.</p>;
}

function ReportUnavailable({ publicSlug }: { publicSlug: string }) {
  return (
    <div className={`page-content ${styles.detailPage}`}>
      <Link className={styles.detailBack} href={JOURNAL_ROUTE}>Back to Journal Brain</Link>
      <section className={styles.empty}>
        <span className={styles.sectionLabel}>JOURNAL BRAIN</span>
        <h1>Journal projection unavailable</h1>
        <p>The public entry “{publicSlug}” cannot be reached right now.</p>
      </section>
    </div>
  );
}

function JournalTimeRail({ endAt, startAt }: { endAt: string; startAt: string }) {
  return (
    <aside className={styles.timeRail} aria-label="Event time in your browser time zone">
      <ResearchBrowserTime format="clock" value={startAt} />
      <span>— <ResearchBrowserTime format="clock" value={endAt} /></span>
      <small><ResearchBrowserTime format="date" value={startAt} /></small>
      <i aria-hidden="true" />
    </aside>
  );
}

function ProvenanceRow({ label, value }: { label: string; value: ReactNode }) {
  return <div><dt>{label}</dt><dd>{value || "Unavailable"}</dd></div>;
}

function ObjectRows({ value }: { value: JsonObject }) {
  return Object.entries(value)
    .filter(([, item]) => item !== null && item !== undefined && item !== "")
    .slice(0, 8)
    .map(([key, item]) => (
      <ProvenanceRow
        key={key}
        label={humanizeSentence(key)}
        value={renderScalar(item)}
      />
    ));
}

function renderSourceText(item: JsonObject, tickers: string[], mints: string[]) {
  const text = cleanNarrative(textValue(item.text, "Source text was not retained in the public projection."));
  const references = [
    ...tickers.map((ticker) => ({
      href: `/ticker/${encodeURIComponent(ticker)}`,
      key: `$${ticker}`.toLowerCase(),
      value: `$${ticker}`,
    })),
    ...mints.map((mint) => ({
      href: `/tokens/${encodeURIComponent(mint)}?view=agent`,
      key: mint.toLowerCase(),
      value: mint,
    })),
  ].sort((left, right) => right.value.length - left.value.length);
  if (!references.length) return text;
  const pattern = new RegExp(`(${references.map((reference) => escapeRegExp(reference.value)).join("|")})`, "gi");
  return text.split(pattern).map((part, index) => {
    const reference = references.find((candidate) => candidate.key === part.toLowerCase());
    return reference
      ? <Link href={reference.href} key={`${reference.key}-${index}`}>{part}</Link>
      : <span key={`text-${index}`}>{part}</span>;
  });
}

function arrayValueFromStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map(String).map((item) => item.trim()).filter(Boolean)
    : [];
}

function compact(value: string) {
  return value.length > 18 ? `${value.slice(0, 7)}…${value.slice(-6)}` : value;
}

function renderScalar(value: unknown): ReactNode {
  if (typeof value === "string" && !Number.isNaN(new Date(value).getTime()) && /T|\+\d{2}/.test(value)) {
    return <ResearchBrowserTime value={value} />;
  }
  if (typeof value === "object" && value !== null) return "Stored evidence";
  return String(value);
}

function stateLabel(coverage: string, availability: string) {
  const value = coverage || availability || "analyzed";
  return value.toLowerCase() === "analyzed" ? "Analyzed" : humanizeSentence(value);
}

function sourceClassLabel(platform: string, evidenceClass: string) {
  return `${humanize(platform || "source")} · ${humanize(evidenceClass || "observed")}`;
}

function observationTitle(value: string) {
  const normalized = value.toLowerCase();
  if (normalized.includes("risk") || normalized.includes("warning")) return "Risk note";
  if (normalized.includes("relationship")) return "Relationship";
  if (normalized.includes("market")) return "Market context";
  return "Evidence note";
}

function stageLabel(value: string) {
  const normalized = value.toLowerCase();
  if (normalized.includes("first")) return "FIRST SEEN";
  if (normalized.includes("update")) return "UPDATED";
  return "OBSERVED";
}

function humanize(value: string) {
  return value.replaceAll("_", " ").toUpperCase();
}

function humanizeSentence(value: string) {
  const text = value.replaceAll("_", " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Unavailable";
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
