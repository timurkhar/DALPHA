import { researchEntityLabel } from "@/components/research-card-content";

export type ResearchOwnerRef = {
  authority: string; contract: string; object_id: string; version: string;
  fingerprint?: string; known_at: string; event_at?: string | null;
};
export type ResearchClaim = {
  claim_id: string; assessment_field_path: string; content: string;
  display_semantics: "inference" | "source_claim" | "verified" | "unknown";
  fact_refs: string[]; owner_refs: ResearchOwnerRef[];
};
export type ResearchSubjectRef = {
  subject_id: string; subject_kind: string; subject_version?: string | null;
  displayLabel?: string | null; identity_status: string; chain_ref?: string | null; asset_address?: string | null;
  // Stored X profile image for an account; identity, else market image for a token. Absent on older APIs.
  imageUrl?: string | null;
};
// One reader line of the Evidence drawer, built by the backend from stored values, never from a saved
// claim. Rows arrive grouped by account and time-ordered; `at` is ISO and is never inside `text`.
export type ResearchEvidenceRow = {
  kind: "call_record" | "attention" | "relation" | "claim";
  text: string;
  // null: about the subject, not said by one account.
  actor: { handle: string; imageUrl?: string | null } | null;
  at: string | null;
  // The same words from the same account, said `count` times; one post link per time in `refs`.
  count: number;
  refs: { kind: "post"; url: string }[];
};
// The backend chooses and gates the reader lead; the page never picks one.
export type ResearchReaderLead = {
  text: string; source: "headline" | "summary" | "non_obvious_connections" | "market_line";
  claimId?: string | null; displaySemantics?: ResearchClaim["display_semantics"] | null;
};
export type ResearchMarketLine = {
  text: string; handle: string; ticker: string | null; mint?: string | null; eventAt: string;
  calledMarketCapUsd: number | null; peakMultiple: number | null; currentMultiple: number | null;
  // "now" only when currentIsFresh; otherwise the text dates the last value.
  marketAt?: string | null; currentIsFresh?: boolean;
};
export type ResearchRead = {
  revisionId: string; seriesId: string; revisionSequence: number;
  supersedesRevisionId: string | null; revisionReason: string; changedFields: string[];
  reviewStatus?: "not_manually_reviewed" | null;
  asOf: string; recordedAt: string; observationsInSelection: number;
  subjects: ResearchSubjectRef[];
  claims: ResearchClaim[]; missingness: string[];
  readerLead?: ResearchReaderLead | null; marketLine?: ResearchMarketLine | null; evidence?: ResearchClaim[];
  // The Evidence drawer. Absent (older API), null (stored values unreadable this time) or empty: no drawer.
  evidenceRows?: ResearchEvidenceRow[] | null;
  // The gated body under the reader lead; null without a lead.
  thought?: ResearchThought | null;
  provenance: { revisionRef: ResearchOwnerRef; assessmentId: string; cardId: string;
    rendererVersion: string; evidenceViewId: string; policyVersion: string };
  sources?: { source_ref: ResearchOwnerRef; text: string }[];
  sourceAvailability?: string;
};
export type ResearchCollection = {
  contract: "protected_research_read_v1"; view: "journal" | "threads";
  selectedAt: string; dataAsOf: string | null;
  coverage: { from: string | null; to: string; truncated: boolean; revisionLimit: number };
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
  items: ResearchRead[];
};

const LABELS: Record<string, string> = {
  non_obvious_connections: "The story so far",
  research_posture_reason: "DALPHA’s take", competing_explanations: "Another way to read this",
  unknowns: "Still uncertain", red_flags: "Risks to the read",
  what_to_watch: "What to watch", what_changes_the_view: "What would change this view",
  confidence_reasons: "Why this remains provisional",
};
const ORDER = ["research_posture_reason", "non_obvious_connections", "competing_explanations", "unknowns",
  "red_flags", "what_to_watch", "what_changes_the_view", "confidence_reasons"];
// Qualification pastes evidence-pack statements into these fields. They are
// the saved record, never reader copy: the drawer renders `evidenceRows`.
const EVIDENCE_FIELDS = new Set(["what_changed", "why_now", "attention_shape"]);

export function researchField(claim: ResearchClaim) {
  return claim.assessment_field_path.replace(/\[\d+\]$/, "");
}

// Legacy metric-first renderings remain inspectable as evidence only.
// Never rewrite, splice or infer a new sentence from a saved claim.
export function isResearchContext(claim: ResearchClaim) {
  return /bounded source set contained|no reducer provider call|fresh semantic pass|publication or trade authority|^Within the \d+-minute window ending/i.test(claim.content)
    || EVIDENCE_FIELDS.has(researchField(claim));
}

export function researchPresentation(read: ResearchRead) {
  // The backend gate owns the lead; an older payload without one shows no lead.
  const lead = read.readerLead ?? null;
  const marketLine = read.marketLine && read.marketLine.text !== lead?.text ? read.marketLine : null;
  const evidence = [
    ...(read.evidence ?? read.claims.filter((claim) => EVIDENCE_FIELDS.has(researchField(claim)))),
    ...read.claims.filter((claim) => isResearchContext(claim) && !EVIDENCE_FIELDS.has(researchField(claim))),
  ];
  // The shared backend filter preserves attribution while selecting human copy.
  // The saved claim that became the lead is not repeated below it.
  const leadClaimId = lead?.claimId || null;
  const reading = read.claims.filter((claim) => !isResearchContext(claim) && !(leadClaimId && claim.claim_id === leadClaimId));
  const blocks = ORDER.flatMap((field) => {
    const claims = reading.filter((claim) => researchField(claim) === field);
    return claims.length ? [{ field, label: LABELS[field], claims }] : [];
  });
  const preview = blocks.filter((block) => ["unknowns", "what_to_watch"].includes(block.field))
    .map((block) => ({ ...block, claims: block.claims.slice(0, 1) }));
  const visibleClaims = new Set(preview.flatMap((block) => block.claims));
  const more = blocks.map((block) => ({ ...block, claims: block.claims.filter((claim) => !visibleClaims.has(claim)) }))
    .filter((block) => block.claims.length);
  return { lead, marketLine, blocks, evidence, preview, more };
}

export function researchSubject(read: ResearchRead) {
  return read.subjects.map((subject) => researchEntityLabel({
    ...subject, kind: subject.subject_kind, key: subject.subject_id,
  })).join(" · ");
}

// The drawer's account groups in the order the backend gave: consecutive rows from the
// same account (case-insensitive) share one header; rows without an account form their own.
export function researchEvidenceGroups(rows: ResearchEvidenceRow[] | null | undefined) {
  const groups: { handle: string | null; imageUrl: string | null; rows: ResearchEvidenceRow[] }[] = [];
  for (const row of rows ?? []) {
    if (!row.text?.trim()) continue;
    const handle = row.actor?.handle?.replace(/^@/, "") || null;
    const last = groups.at(-1);
    if (last && last.handle?.toLowerCase() === handle?.toLowerCase()) {
      last.rows.push(row);
      last.imageUrl ??= row.actor?.imageUrl || null;
    } else {
      groups.push({ handle, imageUrl: row.actor?.imageUrl || null, rows: [row] });
    }
  }
  return groups;
}

export function researchHref(read: ResearchRead, view: "journal" | "threads") {
  const base = view === "journal" ? "/journal-brain" : "/alpha-threads";
  return `${base}/research-${encodeURIComponent(view === "journal" ? read.revisionId : read.seriesId)}`;
}
export function researchSourceUrl(ref: ResearchOwnerRef) {
  if (ref.authority === "public.polling_window_tweet" && ref.contract === "polling_window_tweet_projection_v2") {
    const nativeId = ref.object_id.match(/^\d+:x:(\d{8,25})$/)?.[1];
    return nativeId ? `https://x.com/i/status/${nativeId}` : null;
  }
  const id = ref.object_id.match(/^(?:tweet:(?:x:)?)?(\d{8,25})$/)?.[1];
  return id && /(?:^|\.)tweet$/.test(ref.authority) ? `https://x.com/i/status/${id}` : null;
}

export function researchRevisionAnchor(revisionId: string) {
  return `revision-${encodeURIComponent(revisionId)}`;
}

export function researchThreadHref(read: ResearchRead) {
  return `${researchHref(read, "threads")}#${encodeURIComponent(researchRevisionAnchor(read.revisionId))}`;
}

export function researchChronology(reads: ResearchRead[]) {
  return [...reads].sort((a, b) => a.revisionSequence - b.revisionSequence || a.recordedAt.localeCompare(b.recordedAt));
}

export function researchRevises(read: ResearchRead, previous?: ResearchRead) {
  return Boolean(previous && read.seriesId === previous.seriesId && read.supersedesRevisionId === previous.revisionId);
}

export function researchRevisionRelation(read: ResearchRead) {
  if (!read.supersedesRevisionId) return { label: read.revisionSequence === 1 ? "First observation" : "Earlier observation", tone: "neutral" };
  const reasons: Record<string, { label: string; tone: string }> = {
    new_evidence: { label: "New evidence", tone: "neutral" },
    identity_correction: { label: "Identity clarified", tone: "correction" },
    contradiction: { label: "Conflicting evidence", tone: "correction" },
    outcome: { label: "Outcome", tone: "outcome" },
    review: { label: "View revisited", tone: "neutral" },
  };
  return reasons[read.revisionReason] ?? { label: "Updated view", tone: "neutral" };
}


// Route params can retain percent escapes; decode once before the API encodes its ID.
export function researchRouteId(value: string): string | null {
  try { return decodeURIComponent(value) || null; } catch { return null; }
}

// Entity-centred Alpha Threads: one story per coin, composed and gated by the
// backend. The page renders the lead, the chain and the outcome as given and
// keeps counts, flags and sources in the Evidence drawer.
export type EntityStoryEvent = {
  at: string | null;
  kind: "project" | "first" | "joined" | "warning" | "correction" | "revival" | "faded" | "peak";
  text: string; handle: string | null; sourceUrl: string | null; quote: string | null;
};
export type EntityStoryCoin = {
  chainRef: string | null; mint: string; ticker: string | null; name: string | null; label: string;
  // Identity, else market image; absent on older APIs.
  imageUrl?: string | null;
};
export type EntityStoryVoice = {
  handles: string[]; firstAt: string | null;
  firstCapUsd: number | null; posts: number; sourceUrl: string | null;
};
export type EntityStoryConnect = { kind: "warning" | "one_account" | "linked_coin"; text: string; mint?: string };
export type EntityStory = {
  threadId: string; coin: EntityStoryCoin; updatedAt: string | null;
  admission: ("voices" | "contradiction" | "revival" | "peak")[];
  // The tracker's current read in reader words ("cooling", "a second account joined"); never "confirmed".
  lifecycle?: string | null;
  // The lead names the connection line it opens with; the block shows the others.
  lead: { text: string; source: "entity_story"; connect?: EntityStoryConnect["kind"] | null } | null;
  connects?: EntityStoryConnect[];
  chain: EntityStoryEvent[];
  outcome: { text: string; linked: { label: string; mint: string; text: string }[] } | null;
  cognitiveLine: { text: string; revisionId?: string | null; recordedAt?: string | null } | null;
  evidence: {
    admission: string[]; voices: EntityStoryVoice[];
    projectAccount: { handle: string; posts: number } | null;
    postsNamingCoin: number; postsNotNamingCoin: number; excludedSources: string[];
    // Accounts repeating each other's text: never a voice, only this drawer line.
    sharedTextLeftOut: { accounts: string[]; posts: number } | null;
    market: {
      firstCapUsd: number | null; peakUsd: number | null; peakAt: string | null;
      nowUsd: number | null; nowAt: string | null; nowFrom: "checkpoint" | "snapshot" | "post" | null; nowIsFresh: boolean;
    };
    states: string[]; revivals: number;
    warnings: { handle: string; said: string; firstAt: string | null; lastAt: string | null; confidence?: number | null }[];
    // Drawer-only reads: counts, never lead copy.
    accountRelations?: { text: string; confidence: number | null; firstAt: string | null }[];
    trackRecord?: { handle: string; earlierCoins: number; doubled: number; text: string }[];
    brainLog?: { posts: number; read: number; kept: number; held: number; setAside: number; undecided: number; noWindow: number; text: string; assessment: false } | null;
    // One row per coin: every reason that links it, who posted the links, and its own figures.
    linkedCoins: (EntityStoryCoin & {
      via: "shared_post" | "named_ticker"; reasons?: ("shared_post" | "named_ticker")[]; posts: number;
      accounts?: string[]; outcome?: string | null;
    })[];
    sources: string[];
  };
};
export type EntityStoryCollection = {
  contract: "protected_alpha_entity_threads_v1"; view: "stories"; selectedAt: string; dataAsOf: string | null;
  coverage: { from: string; to: string; truncated: boolean; postLimit: number; posts: number; coins: number; threads: number };
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
  items: EntityStory[];
};

const STORY_KIND: Record<EntityStory["admission"][number], { label: string; tone: string }> = {
  contradiction: { label: "Warned about", tone: "correction" },
  revival: { label: "Came back after a fade", tone: "neutral" },
  peak: { label: "Ran 3x", tone: "outcome" },
  voices: { label: "Accounts joined", tone: "neutral" },
};

export function entityStoryKind(story: EntityStory) {
  const code = (["contradiction", "revival", "peak", "voices"] as const).find((item) => story.admission.includes(item));
  const kind = code ? STORY_KIND[code] : { label: "Coin story", tone: "neutral" };
  // The backend lifecycle tag replaces the admission label; the tone still follows admission.
  const tag = story.lifecycle?.trim();
  return tag ? { ...kind, label: tag.charAt(0).toUpperCase() + tag.slice(1) } : kind;
}

// Why a related coin is related, every reason once: "in the same post and named in a post about this coin".
export function entityStoryLinkReasons(coin: EntityStory["evidence"]["linkedCoins"][number]) {
  const reasons = coin.reasons?.length ? coin.reasons : [coin.via];
  return [...new Set(reasons)].map((reason) => reason === "shared_post" ? "in the same post" : "named in a post about this coin").join(" and ");
}

// Connection lines under the lead, without the one the lead already opens with.
export function entityStoryConnects(story: EntityStory) {
  return (story.connects ?? []).filter((line) => line.kind !== story.lead?.connect);
}

export function entityStoryAnchor(story: EntityStory) {
  return `story-${encodeURIComponent(story.threadId)}`;
}

export function entityStoryTokenHref(mint: string) {
  return `/tokens/${encodeURIComponent(mint)}?view=agent`;
}

// Same spoken amounts as the backend lead: $5.6k, $67k, $1.2M, $832M.
export function entityStoryUsd(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  for (const [threshold, suffix] of [[1e9, "B"], [1e6, "M"], [1e3, "k"]] as const) {
    if (value >= threshold) {
      const scaled = value / threshold;
      return `$${scaled < 10 ? scaled.toFixed(1) : scaled.toFixed(0)}${suffix}`;
    }
  }
  return `$${value.toFixed(0)}`;
}

export function entityStoryMarketSource(from: EntityStory["evidence"]["market"]["nowFrom"]) {
  return from === "checkpoint" ? "a measured checkpoint" : from === "snapshot" ? "a market snapshot" : from === "post" ? "the value stored with a post" : null;
}

// Splits a backend line into text and @handle parts so handles can link to accounts.
export function entityStoryParts(text: string) {
  return text.split(/(@[A-Za-z0-9_]{1,15})/).filter(Boolean).map((part) => (
    /^@[A-Za-z0-9_]{1,15}$/.test(part) ? { handle: part.slice(1), text: part } : { handle: null, text: part }
  ));
}

// Journal Brain (`timeline=thoughts`): the brain's written assessments only,
// newest first, each laid out as a thought. The backend gates the lead and
// every body sentence and picks the link; the page renders them as given.
export type ResearchThoughtPart = {
  text: string; source: "summary" | "non_obvious_connections" | "what_changes_the_view" | "what_to_watch" | "unknowns";
  claimId?: string | null; displaySemantics?: ResearchClaim["display_semantics"] | null;
};
export type ResearchThought = {
  reading: ResearchThoughtPart | null; changesView: ResearchThoughtPart | null;
  watch: ResearchThoughtPart | null; uncertain: ResearchThoughtPart | null;
};
export type JournalThoughtLink = { kind: "story"; threadId: string; page: number } | { kind: "account"; handle: string };
export type JournalThought = { kind: "thought"; entryId: string; at: string; link: JournalThoughtLink | null; read: ResearchRead };
export type JournalThoughtCollection = Omit<ResearchCollection, "items"> & {
  timeline: "journal_thoughts_v1";
  // The newest written assessment; with no entry, the newest one written at all.
  lastWrittenAt: string | null;
  items: JournalThought[];
};

// The thought's body in reading order, with the labels the page shows.
export function journalThoughtParts(read: ResearchRead) {
  const thought = read.thought;
  if (!thought) return [];
  return ([
    ["reading", "How it reads it"], ["changesView", "What would change its view"],
    ["watch", "What to watch"], ["uncertain", "Still uncertain"],
  ] as const).flatMap(([key, label]) => thought[key] ? [{ key, label, part: thought[key]! }] : []);
}

// The coin's story on the Threads tab, on the page the stories read placed it, or the account's page.
export function journalThoughtHref(link: JournalThoughtLink | null) {
  if (!link) return null;
  if (link.kind === "account") return `/accounts/${encodeURIComponent(link.handle)}`;
  const anchor = entityStoryAnchor({ threadId: link.threadId } as EntityStory);
  return `/alpha-threads${link.page > 1 ? `?page=${link.page}` : ""}#${anchor}`;
}

// Chips name only subjects the identity read named, so no chip is ever a truncated mint.
export function journalThoughtNamedRead(read: ResearchRead): ResearchRead {
  return { ...read, subjects: read.subjects.filter((subject) => Boolean(subject.displayLabel)) };
}
