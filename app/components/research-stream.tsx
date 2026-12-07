import { BrainIcon, GraphIcon, GitBranchIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { chainDisplayName } from "@/lib/chain-identity";
import { ResearchTabs } from "@/app/alpha-threads/research-tabs";
import { EntityAvatar } from "@/components/entity-avatar";
import { CaseuiDayArcIcon, CaseuiNarrativeIcon, CaseuiThreadStackIcon } from "@/components/dalpha-icons";
import { ResearchBrowserTime, ResearchBrowserTimeZone } from "@/components/research-browser-time";
import { publicApiFetchResult } from "@/lib/api";
import { researchHref, researchPresentation, researchSourceUrl, researchSubject, researchEvidenceGroups,
  researchChronology, researchRevises, researchRevisionAnchor, researchRevisionRelation, researchThreadHref,
  entityStoryAnchor, entityStoryConnects, entityStoryKind, entityStoryLinkReasons, entityStoryMarketSource, entityStoryParts, entityStoryTokenHref, entityStoryUsd,
  journalThoughtHref, journalThoughtNamedRead, journalThoughtParts,
  type JournalThought, type JournalThoughtCollection, type ResearchThoughtPart,
  type EntityStory, type EntityStoryCollection,
  type ResearchClaim, type ResearchCollection, type ResearchEvidenceRow, type ResearchReaderLead, type ResearchRead,
  type ResearchSubjectRef } from "@/lib/research-presentation";
import journal from "@/app/reports/brain-journal.module.css";
import styles from "./research-stream.module.css";

type View = "journal" | "threads";

export async function ResearchStream({ view, page = "1", asOf, itemId }: {
  view: View; page?: string; asOf?: string; itemId?: string;
}) {
  const currentPage = Math.max(1, Math.min(1000, Number.parseInt(page, 10) || 1));
  // The Threads tab lists per-coin stories; a cognitive thread keeps its own history page.
  if (view === "threads" && !itemId) return EntityStoryStream({ page: currentPage });
  // The Journal tab lists the brain's written assessments as thoughts; an observation keeps its own page.
  if (view === "journal" && !itemId) return JournalThoughtStream({ page: currentPage });
  const query = new URLSearchParams({ page: String(currentPage), pageSize: "12" });
  if (asOf && Number.isFinite(Date.parse(asOf))) query.set("asOf", new Date(asOf).toISOString());
  const result = await publicApiFetchResult<ResearchCollection>(
    `/api/public/v1/research/${view}${itemId ? `/${encodeURIComponent(itemId)}` : ""}?${query}`,
    { protectedResearch: true, timeoutMs: 12_000 },
  );
  if (itemId && result.state === "not-found") notFound();
  const payload = result.state === "ok" ? result.data : null;
  const items = payload?.items ?? [];
  const first = items[0];
  const threadDetail = Boolean(itemId && view === "threads");
  const ordered = threadDetail ? researchChronology(items) : items;
  const count = payload ? (itemId ? items.length : payload.pagination.totalItems) : null;
  const unit = view === "journal" || itemId ? "observation" : "thread";
  const title = itemId && first ? researchSubject(first) : view === "journal" ? "Journal Brain" : "Alpha Threads";
  const pageLink = (next: number) => {
    const params = new URLSearchParams({ page: String(next), asOf: payload?.selectedAt || "" });
    if (view === "journal") params.set("view", "journal");
    return `/alpha-threads?${params}`;
  };
  return <div className={`page-content ${journal.page} ${styles.page}`}>
    {itemId ? <Link className={`link-pill ${styles.back}`} href={view === "journal" ? "/alpha-threads?view=journal" : "/alpha-threads"}>
      Back to {view === "journal" ? "Journal Brain" : "Threads"}</Link> : null}
    <div className={styles.researchHero}>
      {threadDetail && first ? <CurrentResearch read={first} count={items.length} truncated={Boolean(payload?.coverage.truncated)} /> : <header className={journal.pageHeader}>
        <h1>{title}</h1>
        <p>{view === "journal"
          ? "What DALPHA noticed, how it reads the evidence, and what could change its view."
          : "Follow the stories taking shape, the evidence behind them, and how our view changes."}</p>
        <div className={journal.headerFacts}>
          <span><CaseuiThreadStackIcon size={17} weight="light" />{count ?? "—"} {unit}{count === 1 ? "" : "s"}{payload?.coverage.truncated ? " in selection" : ""}</span>
          <span><CaseuiNarrativeIcon size={17} weight="light" />Follow the story. Check the sources.</span>
          <span><CaseuiDayArcIcon size={17} weight="light" /><ResearchBrowserTimeZone /></span>
        </div>
      </header>}
      <ResearchTabs active={view} className={styles.attachedTabs} />
    </div>
    <section className={journal.journalWorkspace} aria-label={view === "journal" ? "Journal reads" : "Research histories"}>
      <header className={journal.journalStatus}>
        <strong>{itemId ? (view === "journal" ? "The observation" : "How the story unfolded") : "Latest observations"}</strong>
        <span>{threadDetail ? <>From the first observation to the latest view · <ResearchBrowserTimeZone /></> : payload?.dataAsOf ? <>Last update · <ResearchBrowserTime value={payload.dataAsOf} /></> : "Waiting for the first observation"}</span>
      </header>
      {payload?.coverage.truncated ? <p className={styles.notice}>Showing the latest {payload.coverage.revisionLimit} observations. Earlier history may not be included.</p> : null}
      {!itemId && payload ? <p className={styles.notice}>Last 90 days · {view === "threads" ? "Open a thread to follow its development." : "Open an observation to read the sources, or follow its thread."}</p> : null}
      {items.length ? <ol className={styles.timeline} data-view={view} aria-label={threadDetail ? "Revision chronology" : "Research readings"}>
        {ordered.map((read, index) => <ResearchEntry read={read} key={read.revisionId} view={view}
          previous={threadDetail ? ordered[index - 1] : undefined} latest={threadDetail && read.revisionId === first?.revisionId}
          chronology={threadDetail} visibleIds={threadDetail ? items.map((item) => item.revisionId) : []}
          expanded={Boolean(itemId)} sourceDetail={Boolean(itemId && view === "journal")} />)}
      </ol> : <div className={styles.empty} role="status">
        <strong>{payload ? "No observations in this period yet" : "We couldn’t load the observations"}</strong>
        <p>{payload ? "New observations will appear here as DALPHA follows the evidence." : "Refresh the page or try again in a moment."}</p>
      </div>}
    </section>
    {!itemId && payload && payload.pagination.totalPages > 1 ? <nav className={styles.pagination} aria-label="Research pagination">
      {currentPage > 1 ? <Link className="link-pill" href={pageLink(currentPage - 1)}>Newer</Link> : <span />}
      <span>Page {currentPage} of {payload.pagination.totalPages}</span>
      {currentPage < payload.pagination.totalPages ? <Link className="link-pill" href={pageLink(currentPage + 1)}>Older</Link> : <span />}
    </nav> : null}
  </div>;
}

function CurrentResearch({ read, count, truncated }: { read: ResearchRead; count: number; truncated: boolean }) {
  const presentation = researchPresentation(read);
  const watch = presentation.blocks.find((block) => block.field === "what_to_watch");
  const invalidation = presentation.blocks.find((block) => block.field === "what_changes_the_view");
  const uncertainty = presentation.preview.find((block) => block.field === "unknowns")?.claims[0];
  return <section className={styles.currentState} aria-label="The latest view">
    <div className={styles.currentLead}>
      <div className={styles.currentMeta}><GraphIcon size={24} weight="light" /><span>Where the story stands</span></div>
      <h1>{researchSubject(read)}</h1>
      {read.reviewStatus === "not_manually_reviewed" ? <p className={styles.notice}>Not manually reviewed</p> : null}
      {presentation.lead ? <div className={styles.currentThesis}><LeadText lead={presentation.lead} /></div> : <p>The sources are available, but there is no written view yet.</p>}
      {presentation.marketLine ? <p className={styles.marketLine}>{presentation.marketLine.text}</p> : null}
      {uncertainty ? <div className={styles.summaryCaveat}><strong>Still uncertain</strong><ClaimText claim={uncertainty} /></div> : null}
      <a className={`link-pill ${styles.jump}`} href={`#${encodeURIComponent(researchRevisionAnchor(read.revisionId))}`}>Read the latest update</a>
    </div>
    <dl className={styles.currentMetrics}>
      <div><dt>{truncated ? "Observations shown" : "Observations in this thread"}</dt><dd>{count}</dd></div>
      <div><dt>Last update · local time</dt><dd className={styles.metricTime}><ResearchBrowserTime value={read.recordedAt} /></dd></div>
    </dl>
    {watch || invalidation ? <div className={styles.decisionBoundary}>
      {watch ? <div><h2>Watching now</h2><ClaimText claim={watch.claims[0]} /></div> : null}
      {invalidation ? <div><h2>What would change this view</h2><ClaimText claim={invalidation.claims[0]} /></div> : null}
    </div> : null}
  </section>;
}

function ClaimText({ claim }: { claim: ResearchClaim }) {
  return <p data-claim-id={claim.claim_id}>{claim.display_semantics === "source_claim" ? <small className={styles.semantics}>According to the source · </small> : null}{claim.content}</p>;
}

function LeadText({ lead }: { lead: ResearchReaderLead }) {
  return <p data-claim-id={lead.claimId || undefined} data-lead-source={lead.source}>{lead.displaySemantics === "source_claim" ? <small className={styles.semantics}>According to the source · </small> : null}{lead.text}</p>;
}

function ResearchEntry({ read, view, expanded, sourceDetail, chronology, previous, latest, visibleIds, marker }: {
  read: ResearchRead; view: View; expanded: boolean; sourceDetail: boolean;
  chronology: boolean; previous?: ResearchRead; latest: boolean; visibleIds: string[]; marker?: string;
}) {
  const presentation = researchPresentation(read);
  const detail = researchHref(read, view);
  const linkedSubjects = uniqueSubjectLinks(read.subjects);
  const linkedSubjectOccurrences = read.subjects
    .map(subjectLink)
    .filter((item): item is SubjectLink => Boolean(item));
  const titleDuplicatesAccountIdentity = linkedSubjects.length === 1
    && (linkedSubjects[0].kind === "account" || linkedSubjects[0].label === researchSubject(read))
    && linkedSubjectOccurrences.length === read.subjects.length
    && linkedSubjectOccurrences.every((item) => item.key === linkedSubjects[0].key);
  const relation = researchRevisionRelation(read);
  const connected = chronology && researchRevises(read, previous);
  const parentHref = read.supersedesRevisionId && visibleIds.includes(read.supersedesRevisionId)
    ? `#${encodeURIComponent(researchRevisionAnchor(read.supersedesRevisionId))}`
    : `/journal-brain/research-${encodeURIComponent(read.supersedesRevisionId || "")}`;
  return <li className={styles.node} id={researchRevisionAnchor(read.revisionId)} data-connected={connected || undefined} data-tone={relation.tone}>
    <aside className={styles.rail} aria-label="Revision position">
      <span>{chronology ? String(read.revisionSequence).padStart(2, "0") : <ResearchBrowserTime format="clock" value={read.recordedAt} />}</span>
      <i aria-hidden="true" />
      <small>{chronology ? (read.revisionSequence === 1 ? "START" : "UPDATE") : <ResearchBrowserTime format="day" uppercase value={read.recordedAt} />}</small>
    </aside>
    <article className={styles.revision}>
      <div className={styles.revisionTopline}>
        <div><GitBranchIcon size={20} weight="light" /><strong>{marker ? `${marker} · ${relation.label}` : relation.label}</strong>{latest ? <span className={styles.latest}>Latest view</span> : null}</div>
        <div className={styles.entryMeta}><ResearchBrowserTime value={read.recordedAt} /></div>
      </div>
      <header className={styles.entryHeader}>
        <ResearchSubjectLinks links={linkedSubjects} />
        {!titleDuplicatesAccountIdentity ? <Link className={styles.threadTitle} href={detail}>{researchSubject(read)}</Link> : null}
      </header>
      {presentation.lead ? <div className={styles.lead}><LeadText lead={presentation.lead} /></div> : null}
      {presentation.marketLine ? <p className={styles.marketLine}>{presentation.marketLine.text}</p> : null}
      <div className={styles.blocks}>{presentation.preview.map((block) => (
        block.field === "unknowns" || block.field === "what_to_watch"
          ? <details className={styles.compactInsight} key={block.field}><summary>{block.label}</summary><div>{block.claims.map((claim) => <ClaimText claim={claim} key={claim.claim_id} />)}</div></details>
          : <section key={block.field}><h3>{block.label}</h3>{block.claims.map((claim) => <ClaimText claim={claim} key={claim.claim_id} />)}</section>
      ))}</div>
      {presentation.more.length ? <details className={styles.disclosure}><summary>Read the full analysis</summary><div className={styles.blocks}>{presentation.more.map((block) => <section key={block.field}><h3>{block.label}</h3>{block.claims.map((claim) => <ClaimText key={claim.claim_id} claim={claim} />)}</section>)}</div></details> : null}
      <ResearchEvidence rows={read.evidenceRows} subject={namedSubjects(read)} />
      {read.supersedesRevisionId ? <p className={styles.lineage}>See <a href={parentHref}>{connected ? <>the previous view · <ResearchBrowserTime value={previous!.recordedAt} /></> : "the earlier view"}</a></p> : null}
      {!sourceDetail ? <footer className={styles.footer}>
        <Link className="link-pill" href={researchHref(read, "journal")}>Read the sources</Link>
      </footer> : null}
      {!chronology ? <aside className={styles.branch} aria-label="Research history">
        <div><GitBranchIcon size={19} weight="light" /><span>{view === "journal" ? "Part of a developing story" : "Follow the story"}</span></div>
        {!titleDuplicatesAccountIdentity ? <strong>{researchSubject(read)}</strong> : null}
        <p>{view === "threads" ? `${read.observationsInSelection} ${read.observationsInSelection === 1 ? "observation" : "observations"} in this selection` : "See what came before and how the view developed."}</p>
        <a href={researchThreadHref(read)}>Explore the thread</a>
      </aside> : null}
      {expanded ? <details className={styles.disclosure}><summary>About this observation</summary><p>Based on sources available through <ResearchBrowserTime value={read.asOf} /> · browser local time</p>
        {read.subjects.some((subject) => subject.chain_ref) ? <p className={styles.identity}>{read.subjects.map((subject) => [subject.chain_ref ? chainDisplayName(subject.chain_ref) : null, subject.asset_address].filter(Boolean).join(" · ")).join(" / ")}</p> : null}</details> : null}
      {sourceDetail ? <>
        <section className={styles.sources}><h3>Sources behind this read</h3>
          {read.sources?.length ? read.sources.map((source, index) => {
            const url = researchSourceUrl(source.source_ref);
            return <blockquote key={index}><p>{source.text}</p><footer>
              {url ? <a href={url} target="_blank" rel="noopener noreferrer">Open source</a> : <span>Source excerpt</span>}
              <ResearchBrowserTime value={source.source_ref.event_at || source.source_ref.known_at} />
            </footer></blockquote>;
          }) : <p>The original excerpts are unavailable for this observation.</p>}
        </section>
      </> : null}
    </article>
  </li>;
}

async function JournalThoughtStream({ page }: { page: number }) {
  const query = new URLSearchParams({ page: String(page), pageSize: "12", timeline: "thoughts" });
  const result = await publicApiFetchResult<JournalThoughtCollection>(
    `/api/public/v1/research/journal?${query}`,
    { protectedResearch: true, timeoutMs: 12_000 },
  );
  const payload = result.state === "ok" && result.data.timeline === "journal_thoughts_v1" ? result.data : null;
  const items = payload?.items ?? [];
  return <div className={`page-content ${journal.page} ${styles.page}`}>
    <div className={styles.researchHero}>
      <header className={journal.pageHeader}>
        <h1>Journal Brain</h1>
        <p>What DALPHA noticed, how it reads the evidence, and what could change its view.</p>
      </header>
      <ResearchTabs active="journal" className={styles.attachedTabs} />
    </div>
    <section className={journal.journalWorkspace} aria-label="Journal reads">
      <header className={journal.journalStatus}>
        <strong>Written assessments</strong>
        <span>{payload ? "Newest first" : "Waiting for the first assessment"}</span>
      </header>
      {items.length && payload?.lastWrittenAt ? <p className={styles.notice}>Last written <ResearchBrowserTime format="date" value={payload.lastWrittenAt} /></p> : null}
      {items.length ? <ol className={styles.timeline} data-view="journal" aria-label="Written assessments">
        {items.map((entry) => <ThoughtEntry entry={entry} key={entry.entryId} />)}
      </ol> : <div className={styles.empty} role="status">
        <strong>{payload ? "No written assessments yet." : "We couldn’t load the journal"}</strong>
        <p>{payload
          ? (payload.lastWrittenAt ? <>The last one was written on <ResearchBrowserTime format="date" value={payload.lastWrittenAt} />.</> : "They appear here as DALPHA writes them.")
          : "Refresh the page or try again in a moment."}</p>
      </div>}
    </section>
    {payload && payload.pagination.totalPages > 1 ? <nav className={styles.pagination} aria-label="Journal pagination">
      {page > 1 ? <Link className="link-pill" href={`/alpha-threads?view=journal&page=${page - 1}`}>Newer</Link> : <span />}
      <span>Page {page} of {payload.pagination.totalPages}</span>
      {page < payload.pagination.totalPages ? <Link className="link-pill" href={`/alpha-threads?view=journal&page=${page + 1}`}>Older</Link> : <span />}
    </nav> : null}
  </div>;
}

// One written assessment as a thought: what it noticed, how it reads it, what would change its view.
function ThoughtEntry({ entry }: { entry: JournalThought }) {
  const read = journalThoughtNamedRead(entry.read);
  const lead = read.readerLead;
  const parts = journalThoughtParts(read);
  const subjects = uniqueSubjectLinks(read.subjects);
  const href = journalThoughtHref(entry.link);
  return <li className={styles.node} id={researchRevisionAnchor(read.revisionId)} data-tone="neutral" data-kind="thought">
    <aside className={styles.rail} aria-label="When it was written">
      <span><ResearchBrowserTime format="clock" value={entry.at} /></span>
      <i aria-hidden="true" />
      <small><ResearchBrowserTime format="day" uppercase value={entry.at} /></small>
    </aside>
    <article className={styles.revision}>
      <div className={styles.revisionTopline}>
        <div><BrainIcon size={20} weight="light" /><strong>What it noticed</strong></div>
        <div className={styles.entryMeta}><ResearchBrowserTime value={entry.at} /></div>
      </div>
      {subjects.length ? <header className={styles.entryHeader}><ResearchSubjectLinks links={subjects} /></header> : null}
      {lead ? <div className={styles.lead}><LeadText lead={lead} /></div> : null}
      {parts.length ? <div className={styles.blocks}>{parts.map(({ key, label, part }) => (
        <section key={key} data-part={key}><h3>{label}</h3><ThoughtText part={part} /></section>
      ))}</div> : null}
      <ResearchEvidence rows={read.evidenceRows} subject={namedSubjects(read)} />
      <footer className={styles.footer}>
        {href ? <Link className="link-pill" href={href}>{entry.link?.kind === "account" ? `Open @${entry.link.handle}’s page` : "Read the coin’s story"}</Link> : null}
        <Link className="link-pill" href={researchHref(read, "journal")}>Read the sources</Link>
      </footer>
    </article>
  </li>;
}

function ThoughtText({ part }: { part: ResearchThoughtPart }) {
  return <p data-claim-id={part.claimId || undefined} data-part-source={part.source}>{part.displaySemantics === "source_claim" ? <small className={styles.semantics}>According to the source · </small> : null}{part.text}</p>;
}

async function EntityStoryStream({ page }: { page: number }) {
  const query = new URLSearchParams({ page: String(page), pageSize: "12" });
  const result = await publicApiFetchResult<EntityStoryCollection>(
    `/api/public/v1/research/stories?${query}`,
    { protectedResearch: true, timeoutMs: 12_000 },
  );
  const payload = result.state === "ok" ? result.data : null;
  const items = payload?.items ?? [];
  const total = payload?.pagination.totalItems ?? 0;
  return <div className={`page-content ${journal.page} ${styles.page}`}>
    <div className={styles.researchHero}>
      <header className={journal.pageHeader}>
        <h1>Alpha Threads</h1>
        <p>Stories around a coin: who posted it first, who joined or warned about it, and what the market did next.</p>
      </header>
      <ResearchTabs active="threads" className={styles.attachedTabs} />
    </div>
    <section className={journal.journalWorkspace} aria-label="Coin stories">
      <header className={journal.journalStatus}>
        <strong>Latest stories{payload ? <span className={styles.statusCount}>· {total}</span> : null}</strong>
      </header>
      {items.length ? <ol className={styles.timeline} data-view="stories" aria-label="Coin stories">
        {items.map((story) => <EntityStoryEntry key={story.threadId} story={story} />)}
      </ol> : <div className={styles.empty} role="status">
        <strong>{payload ? "No coin stories in the last 14 days" : "We couldn’t load the stories"}</strong>
        <p>{payload ? "A story appears when a second account posts about the same coin, or the coin is warned about, comes back or runs." : "Refresh the page or try again in a moment."}</p>
      </div>}
    </section>
    {payload && payload.pagination.totalPages > 1 ? <nav className={styles.pagination} aria-label="Story pagination">
      {page > 1 ? <Link className="link-pill" href={`/alpha-threads?page=${page - 1}`}>Newer</Link> : <span />}
      <span>Page {page} of {payload.pagination.totalPages}</span>
      {page < payload.pagination.totalPages ? <Link className="link-pill" href={`/alpha-threads?page=${page + 1}`}>Older</Link> : <span />}
    </nav> : null}
  </div>;
}

function EntityStoryEntry({ story }: { story: EntityStory }) {
  const kind = entityStoryKind(story);
  const connects = entityStoryConnects(story);
  const outcome = story.outcome ? [story.outcome.text, ...story.outcome.linked.map((item) => `${item.label}: ${item.text}`)].join(" ") : null;
  return <li className={styles.node} id={entityStoryAnchor(story)} data-tone={kind.tone}>
    <aside className={styles.rail} aria-label="Last update">
      <span><ResearchBrowserTime format="clock" value={story.updatedAt} /></span>
      <i aria-hidden="true" />
      <small><ResearchBrowserTime format="day" uppercase value={story.updatedAt} /></small>
    </aside>
    <article className={styles.revision}>
      <div className={styles.revisionTopline}>
        <div><GitBranchIcon size={20} weight="light" /><strong>{kind.label}</strong></div>
        <div className={styles.entryMeta}><ResearchBrowserTime value={story.updatedAt} /></div>
      </div>
      <header className={styles.entryHeader}>
        <div className={styles.subjectLinks} aria-label="The coin">
          <Link data-kind="token" href={entityStoryTokenHref(story.coin.mint)}>
            <EntityAvatar className={styles.subjectAvatar} imageUrl={story.coin.imageUrl ?? null} label={story.coin.label.replace(/^\$/, "").slice(0, 2).toUpperCase()} seed={`token:${story.coin.mint}`} shape="square" />
            <span>{story.coin.label}</span>
          </Link>
        </div>
      </header>
      {story.lead ? <div className={styles.lead}><p data-lead-source={story.lead.source}>{story.lead.text}</p></div> : null}
      {connects.length ? <div className={styles.blocks}><section aria-label="How it connects"><h3>How it connects</h3>
        {connects.map((line, index) => <p key={`${line.kind}-${line.mint ?? index}`} data-connect={line.kind}><StoryLine text={line.text} /></p>)}
      </section></div> : null}
      {story.chain.length ? <ol className={styles.storyChain} aria-label="How the story unfolded">
        {story.chain.map((event, index) => <li key={`${event.kind}-${event.at}-${index}`} data-kind={event.kind}>
          <ResearchBrowserTime value={event.at} />
          <p><StoryLine text={event.text} />{event.quote ? <q>{event.quote}</q> : null}</p>
          {event.sourceUrl ? <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer">Open post</a> : null}
        </li>)}
      </ol> : null}
      {outcome ? <p className={styles.marketLine}>{outcome}</p> : null}
      {story.cognitiveLine ? <div className={styles.blocks}><section><h3>From the research journal</h3><p>{story.cognitiveLine.text}</p></section></div> : null}
      <details className={styles.disclosure}><summary>Evidence</summary><EntityStoryEvidence story={story} /></details>
    </article>
  </li>;
}

function StoryLine({ text }: { text: string }) {
  return <>{entityStoryParts(text).map((part, index) => part.handle
    ? <Link href={`/accounts/${encodeURIComponent(part.handle)}`} key={index}>{part.text}</Link>
    : <span key={index}>{part.text}</span>)}</>;
}

// The named subjects as their chips read ("@handle", "$TICKER"), never an address or a fallback title.
function namedSubjects(read: ResearchRead) {
  return uniqueSubjectLinks(journalThoughtNamedRead(read).subjects).map((item) => item.label).join(" · ");
}

// The Evidence drawer of a read, in the story drawer's list: one account chip per group, in the
// backend's order. Saved claims never print here; with no rows there is no drawer.
function ResearchEvidence({ rows, subject }: { rows?: ResearchEvidenceRow[] | null; subject: string }) {
  const groups = researchEvidenceGroups(rows);
  if (!groups.length) return null;
  return <details className={styles.disclosure}><summary>Evidence</summary><dl className={styles.storyEvidence}>
    {groups.map((group, index) => <Fragment key={`${group.handle ?? "about"}-${index}`}>
      {group.handle ? <dt><div className={styles.subjectLinks}>
        <Link data-kind="account" href={`/accounts/${encodeURIComponent(group.handle)}`}>
          <EntityAvatar className={styles.subjectAvatar} imageUrl={group.imageUrl} label={group.handle.slice(0, 2).toUpperCase()} seed={`account:${group.handle}`} shape="circle" />
          <span>@{group.handle}</span>
        </Link>
      </div></dt> : <dt>{subject ? `About ${subject}` : "About this read"}</dt>}
      <dd>{group.rows.map((row, rowIndex) => <EvidenceLine key={rowIndex} row={row} />)}</dd>
    </Fragment>)}
  </dl></details>;
}

function EvidenceLine({ row }: { row: ResearchEvidenceRow }) {
  const posts = (row.refs ?? []).filter((ref) => ref.kind === "post" && /^https:\/\//i.test(ref.url));
  return <p data-evidence-kind={row.kind}>
    <StoryLine text={row.text} />
    {row.count > 1 ? <> · <span title={`Said ${row.count} times`}>×{row.count}</span></> : null}
    {row.at ? <> · <ResearchBrowserTime value={row.at} /></> : null}
    {posts.map((ref, index) => <Fragment key={index}> · <a href={ref.url} target="_blank" rel="noopener noreferrer">{posts.length === 1 ? "Open post" : `Post ${index + 1}`}</a></Fragment>)}
  </p>;
}

function EntityStoryEvidence({ story }: { story: EntityStory }) {
  const evidence = story.evidence;
  const market = evidence.market;
  const now = entityStoryUsd(market.nowUsd);
  const source = entityStoryMarketSource(market.nowFrom);
  return <dl className={styles.storyEvidence}>
    <dt>Why this is a story</dt><dd>{evidence.admission.join(" · ")}</dd>
    <dt>Accounts</dt>
    <dd>{evidence.voices.map((voice, index) => <p key={index}>
      <StoryLine text={`@${voice.handles[0]}`} />
      {" · "}{voice.posts} {voice.posts === 1 ? "post" : "posts"}
      {entityStoryUsd(voice.firstCapUsd) ? ` · first at ${entityStoryUsd(voice.firstCapUsd)}` : ""}
      {voice.firstAt ? <> · <ResearchBrowserTime value={voice.firstAt} /></> : null}
    </p>)}</dd>
    {evidence.projectAccount ? <><dt>The project’s own account</dt><dd><StoryLine text={`@${evidence.projectAccount.handle}`} /> · {evidence.projectAccount.posts} {evidence.projectAccount.posts === 1 ? "post" : "posts"}, shown but not counted</dd></> : null}
    <dt>Posts about this coin</dt>
    <dd>{evidence.postsNamingCoin} {evidence.postsNamingCoin === 1 ? "names" : "name"} the coin{evidence.postsNotNamingCoin ? ` · ${evidence.postsNotNamingCoin} linked to it ${evidence.postsNotNamingCoin === 1 ? "does" : "do"} not name it and ${evidence.postsNotNamingCoin === 1 ? "is" : "are"} left out` : ""}</dd>
    {evidence.sharedTextLeftOut ? <><dt>Left out</dt><dd>{evidence.sharedTextLeftOut.accounts.length} accounts posting the same text were left out ({evidence.sharedTextLeftOut.posts} {evidence.sharedTextLeftOut.posts === 1 ? "post" : "posts"}): {evidence.sharedTextLeftOut.accounts.map((handle) => `@${handle}`).join(", ")}</dd></> : null}
    <dt>Market</dt>
    <dd>
      {now ? <p>{market.nowIsFresh ? "Now" : "Last measured"} {now}{source ? `, from ${source}` : ""}{market.nowAt ? <> · <ResearchBrowserTime value={market.nowAt} /></> : null}</p> : null}
      {entityStoryUsd(market.firstCapUsd) ? <p>First post at {entityStoryUsd(market.firstCapUsd)}</p> : null}
      {entityStoryUsd(market.peakUsd) ? <p>Highest measured {entityStoryUsd(market.peakUsd)}{market.peakAt ? <> · <ResearchBrowserTime value={market.peakAt} /></> : null}</p> : null}
    </dd>
    {evidence.states.length ? <><dt>How the tracker saw it</dt><dd>{evidence.states.join(" · ")}</dd></> : null}
    {evidence.warnings.length ? <><dt>Warnings on record</dt><dd>{evidence.warnings.map((warning, index) => <p key={index}><StoryLine text={`@${warning.handle} ${warning.said} it`} />{typeof warning.confidence === "number" ? ` · reviewed, confidence ${warning.confidence.toFixed(2)}` : ""}{warning.firstAt ? <> · <ResearchBrowserTime value={warning.firstAt} /></> : null}</p>)}</dd></> : null}
    {evidence.accountRelations?.length ? <><dt>Between these accounts</dt><dd>{evidence.accountRelations.map((relation, index) => <p key={index}><StoryLine text={relation.text} />{typeof relation.confidence === "number" ? ` · reviewed, confidence ${relation.confidence.toFixed(2)}` : ""}{relation.firstAt ? <> · <ResearchBrowserTime value={relation.firstAt} /></> : null}</p>)}</dd></> : null}
    {evidence.trackRecord?.length ? <><dt>Track record when they posted</dt><dd>{evidence.trackRecord.map((record) => <p key={record.handle}><StoryLine text={record.text} /></p>)}</dd></> : null}
    {evidence.brainLog ? <><dt>Post processing, not an assessment</dt><dd><p>{evidence.brainLog.text}</p></dd></> : null}
    {evidence.linkedCoins.length ? <><dt>Related coins</dt><dd>{evidence.linkedCoins.map((coin) => <p key={coin.mint}>
      <Link href={entityStoryTokenHref(coin.mint)}>{coin.label}</Link> · {entityStoryLinkReasons(coin)} · {coin.posts} {coin.posts === 1 ? "post" : "posts"}{coin.accounts?.length === 1 ? <>{coin.posts === 1 ? ", by " : ", all from "}<StoryLine text={`@${coin.accounts[0]}`} /></> : null}
      {coin.outcome && !story.outcome?.linked.some((item) => item.mint === coin.mint) ? ` · ${coin.outcome}` : null}
    </p>)}</dd></> : null}
    {evidence.sources.length ? <><dt>Sources</dt><dd className={styles.storySources}>{evidence.sources.map((url, index) => <a href={url} key={url} target="_blank" rel="noopener noreferrer">Post {index + 1}</a>)}</dd></> : null}
  </dl>;
}

type SubjectLink = NonNullable<ReturnType<typeof subjectLink>>;

function uniqueSubjectLinks(subjects: ResearchSubjectRef[]): SubjectLink[] {
  const unique = new Map<string, SubjectLink>();
  for (const item of subjects.map(subjectLink)) {
    if (!item) continue;
    const key = `${item.kind}:${item.key}`;
    // The last reference names the chip, as before; an image from any reference is kept.
    unique.set(key, { ...item, imageUrl: item.imageUrl ?? unique.get(key)?.imageUrl ?? null });
  }
  return [...unique.values()];
}

function ResearchSubjectLinks({ links }: { links: SubjectLink[] }) {
  if (!links.length) return null;
  return <div className={styles.subjectLinks} aria-label="Linked research subjects">{links.map((item) => (
    <Link data-kind={item.kind} href={item.href} key={`${item.kind}:${item.key}`}>
      <EntityAvatar className={styles.subjectAvatar} imageUrl={item.imageUrl} label={item.avatarLabel} seed={`${item.kind}:${item.key}`} shape={item.kind === "account" ? "circle" : "square"} />
      <span>{item.label}</span>
    </Link>
  ))}</div>;
}

function subjectLink(subject: ResearchSubjectRef) {
  const id = subject.subject_id;
  const imageUrl = subject.imageUrl || null;
  if (id.startsWith("account:x:")) {
    const handle = id.slice(10);
    return handle ? { kind: "account", key: handle, href: `/accounts/${encodeURIComponent(handle)}`, label: `@${handle}`, avatarLabel: handle.slice(0, 2).toUpperCase(), imageUrl } : null;
  }
  if (subject.asset_address) {
    const address = subject.asset_address;
    const named = subject.displayLabel?.trim();
    return { kind: "token", key: `${subject.chain_ref || "chain"}:${address}`, href: `/tokens/${encodeURIComponent(address)}?view=agent`, label: named || compactIdentity(address), avatarLabel: named ? named.replace(/^\$/, "").slice(0, 2).toUpperCase() : "TK", imageUrl };
  }
  if (id.startsWith("ticker:")) {
    const ticker = id.slice(7);
    return ticker ? { kind: "ticker", key: ticker, href: `/ticker/${encodeURIComponent(ticker)}`, label: `$${ticker}`, avatarLabel: ticker.slice(0, 2).toUpperCase(), imageUrl } : null;
  }
  return null;
}

function compactIdentity(value: string) {
  return value.length > 18 ? `${value.slice(0, 7)}…${value.slice(-6)}` : value;
}
