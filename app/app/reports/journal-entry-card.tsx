import Link from "next/link";

import { ResearchBrowserTime, ResearchBrowserTimeRange } from "@/components/research-browser-time";
import {
  arrayValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";
import { cleanPublicBrainNarrative as cleanNarrative } from "@/lib/public-brain-text";
import {
  humanizeJournalObservation,
  journalEntityName,
  journalObservationLabel,
  journalReadPresentation,
} from "@/lib/journal-brain-presentation";

import styles from "./brain-journal.module.css";

const JOURNAL_ROUTE = "/journal-brain";

export function JournalEntryCard({ entry }: { entry: JsonObject }) {
  const slug = textValue(entry.slug);
  const cycle = objectValue(entry.cycle);
  const metrics = objectValue(entry.metrics);
  const entities = arrayValue(entry.entities).filter(
    (entity) => textValue(entity.summary) || textValue(objectValue(entity.object).displayName),
  );
  const observations = arrayValue(entry.observations);
  const startAt = textValue(cycle.startAt);
  const endAt = textValue(cycle.endAt);
  const read = journalReadPresentation(entry);
  const summary = read.summary.startsWith(read.title)
    ? read.summary.slice(read.title.length).trim() : read.summary;
  const sourceCount = numberValue(metrics.independentEvidence);

  return (
    <article className={styles.entry}>
      <JournalTimeRail endAt={endAt} startAt={startAt} />
      <div className={styles.entryCard} data-read-kind={read.kind}>
        <header className={styles.entryHeader}>
          <span>{read.eyebrow}</span>
          <span className={styles.readStatus} data-read-kind={read.kind}>{read.statusLabel}</span>
        </header>
        <h2 className={styles.readTitle}>{read.title}</h2>
        {summary ? <p className={styles.readSummary}>{summary}</p> : null}
        {read.change || read.boundary ? (
          <div className={styles.readNotes}>
            {read.change ? <div><span>What changed</span><p>{read.change}</p></div> : null}
            {read.boundary ? <div><span>What would change this</span><p>{read.boundary}</p></div> : null}
          </div>
        ) : null}
        <div className={styles.sourceLine}>
          {read.actors.length ? <span>{read.actors.slice(0, 4).join(" · ")}</span> : null}
          {sourceCount !== null ? <span>{sourceCount} independent {sourceCount === 1 ? "source" : "sources"}</span> : null}
          {slug ? <Link className="link-pill" href={`${JOURNAL_ROUTE}/${encodeURIComponent(slug)}`}>Read sources &amp; trace</Link> : null}
        </div>
        {entities.length || observations.length ? (
          <details className={styles.evidenceDisclosure}>
            <summary>Supporting observations</summary>
            {entities.slice(0, 2).map((entity, index) => <EntitySignal entity={entity} key={textValue(entity.key) || index} />)}
            {observations.slice(0, 2).map((observation, index) => (
              <div className={styles.previewRow} key={textValue(observation.key) || index}>
                <span>{journalObservationLabel(textValue(observation.summary))}</span>
                <p>{humanizeJournalObservation(textValue(observation.summary))}</p>
              </div>
            ))}
          </details>
        ) : null}
      </div>
    </article>
  );
}

export function JournalMonitoringGroup({ entries, kind }: { entries: JsonObject[]; kind: "quiet" | "unavailable" }) {
  const newest = objectValue(entries[0].cycle);
  const oldest = objectValue(entries.at(-1)?.cycle);
  return (
    <div className={`${styles.entry} ${styles.monitoringEntry}`}>
      <JournalTimeRail startAt={textValue(oldest.startAt)} endAt={textValue(newest.endAt)} />
      <details className={styles.monitoringGroup} data-read-kind={kind}>
        <summary>
          <strong>{kind === "quiet" ? "No material update recorded" : "Interpretation unavailable"}</strong>{" "}
          <span>{entries.length} {entries.length === 1 ? "window" : "windows"} · View records</span>
        </summary>
        <p>{kind === "quiet"
          ? "These monitoring records contain no substantive read. Source records remain available below."
          : "These records have no readable interpretation. This does not establish that nothing happened."}</p>
        <ul>{entries.map((entry) => (
          <li key={textValue(entry.slug)}>
            <Link href={`${JOURNAL_ROUTE}/${encodeURIComponent(textValue(entry.slug))}`}>
              <ResearchBrowserTimeRange start={textValue(objectValue(entry.cycle).startAt)} end={textValue(objectValue(entry.cycle).endAt)} />
            </Link>
            <span>{journalReadPresentation(entry).actors.join(" · ")}</span>
          </li>
        ))}</ul>
      </details>
    </div>
  );
}

function JournalTimeRail({ endAt, startAt }: { endAt: string; startAt: string }) {
  return (
    <aside className={styles.timeRail} aria-label="Event time in your browser time zone">
      <ResearchBrowserTime format="clock" value={startAt} />
      <span>— <ResearchBrowserTime format="clock" value={endAt} /></span>
      <small><ResearchBrowserTime format="day" uppercase value={startAt} /></small>
      <i aria-hidden="true" />
    </aside>
  );
}

function EntitySignal({ entity }: { entity: JsonObject }) {
  const object = objectValue(entity.object);
  const href = textValue(object.href);
  const title = journalEntityName(entity) || "Observed entity";
  return (
    <div className={styles.previewRow}>
      <span>{humanize(textValue(object.kind, "entity"))}</span>
      <div>
        {href ? <Link href={href}>{title}</Link> : <strong>{title}</strong>}
        <p>{cleanNarrative(textValue(entity.summary))}</p>
      </div>
      <small>{stageLabel(textValue(entity.stage, "observed"))}</small>
    </div>
  );
}

function humanize(value: string) {
  return value.replaceAll("_", " ").toUpperCase();
}

function stageLabel(value: string) {
  const normalized = value.toLowerCase();
  if (normalized.includes("first")) return "FIRST SEEN";
  if (normalized.includes("update")) return "UPDATED";
  return "OBSERVED";
}
