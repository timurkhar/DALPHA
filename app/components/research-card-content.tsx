import { objectValue, textValue, type JsonObject } from "@/lib/contracts";
import { chainDisplayName } from "@/lib/chain-identity";

import styles from "./research-card-content.module.css";

const FIELD_LABELS = new Map<string, string>([
  ["what_changed", "What changed"], ["why_now", "Why it matters now"],
  ["non_obvious_connections", "Connections in the evidence"],
  ["research_posture", "DALPHA’s take"], ["research_posture_reason", "DALPHA’s take"],
  ["competing_explanations", "Another way to read this"],
  ["uncertainty", "Still uncertain"], ["unknowns", "Still uncertain"],
  ["red_flags", "Risks to the read"], ["what_to_watch", "What to watch"],
  ["invalidation", "What would change this view"], ["what_changes_the_view", "What would change this view"],
  ["confidence_reasons", "Why this remains provisional"], ["attention_shape", "Attention"],
  ["confidence", "Confidence and reasons"],
  ["supporting_evidence", "Supporting evidence"],
  ["contradicting_evidence", "Contradicting evidence"],
]);
const FIELD_ORDER = new Map([...FIELD_LABELS.keys()].map((key, index) => [key, index]));
const PREVIEW_FIELDS = new Set(["what_changed", "uncertainty", "unknowns", "what_to_watch"]);

function fallbackLabel(key: string) {
  return key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Text selection and deduplication belong to the shared backend consumer filter.
// Render whole retained fields, once each; never summarize a source allegation.
export function ResearchCardContent({ event, hasLead = true }: { event: JsonObject; hasLead?: boolean }) {
  const fields = objectValue(event.cardData);
  const blocks = Object.keys(fields)
    .filter((key) => textValue(fields[key]))
    .sort((left, right) => (FIELD_ORDER.get(left) ?? Number.MAX_SAFE_INTEGER) - (FIELD_ORDER.get(right) ?? Number.MAX_SAFE_INTEGER))
    .map((key) => [key, FIELD_LABELS.get(key) ?? fallbackLabel(key)] as const);
  const lead = hasLead ? null : blocks.find(([key]) => ["what_changed", "non_obvious_connections", "why_now", "research_posture"].includes(key));
  const preview = blocks.filter((block) => block === lead || PREVIEW_FIELDS.has(block[0]));
  const more = blocks.filter((block) => !preview.includes(block));
  const render = ([key, label]: readonly [string, string]) => <section key={key} data-research-field={key}>
    <h4>{label}</h4><p>{textValue(fields[key])}</p>
  </section>;
  if (!blocks.length) return null;
  return <div className={styles.content}>
    {preview.length ? <div className={styles.blocks}>{preview.map(render)}</div> : null}
    {more.length ? <details className={styles.disclosure}>
      <summary>Read the full assessment</summary><div className={styles.blocks}>{more.map(render)}</div>
    </details> : null}
  </div>;
}

export function researchEntityLabel(entity: JsonObject): string {
  const label = textValue(entity.label, textValue(entity.displayLabel));
  if (label) return label;
  const ticker = textValue(entity.ticker).replace(/^\$/, "");
  if (ticker) return `$${ticker}`;
  const key = textValue(entity.key, textValue(entity.subject_id));
  const account = key.match(/^account:x:([A-Za-z0-9_]{1,15})$/);
  if (account) return `@${account[1]}`;
  if (entity.kind === "project" && key.startsWith("project:")) return key.slice(8);
  const address = textValue(entity.mint, textValue(entity.asset_address));
  if (address) return `${textValue(entity.chainRef, textValue(entity.chain_ref)) ? `${chainDisplayName(textValue(entity.chainRef, textValue(entity.chain_ref)))} · ` : ""}${address.slice(0, 7)}…${address.slice(-5)}`;
  return "Research observation";
}

export function ResearchEvidenceWindow({ window, timeZone = "UTC" }: { window: JsonObject; timeZone?: string }) {
  const start = textValue(window.start);
  const end = textValue(window.end);
  const valid = (value: string) => Boolean(value && Number.isFinite(Date.parse(value)));
  if (!valid(start) && !valid(end)) return null;
  const clock = (value: string) => new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
    timeZone, timeZoneName: "shortOffset",
  }).format(new Date(value)).replace(/GMT\+0\b/g, "GMT");
  return <div className={styles.window} aria-label="Evidence window">
    <span>Evidence {valid(start) && valid(end) ? "window" : valid(end) ? "through" : "from"}</span>
    {valid(start) ? <time dateTime={start}>{clock(start)}</time> : null}
    {valid(start) && valid(end) ? <span>→</span> : null}
    {valid(end) ? <time dateTime={end}>{clock(end)}</time> : null}
  </div>;
}
