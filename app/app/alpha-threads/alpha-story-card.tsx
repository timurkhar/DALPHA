import Link from "next/link";
import type { ReactNode } from "react";

import { ResearchBrowserTime } from "@/components/research-browser-time";
import {
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

import styles from "./alpha-threads.module.css";
import { StoryStatePanel } from "./story-state-panel";
import { cleanPublicBrainNarrative, MACHINE_READ_FALLBACK } from "@/lib/public-brain-text";

export function hasStoryRead(item: JsonObject) {
  const summary = cleanPublicBrainNarrative(textValue(item.summary));
  if (!summary || summary === MACHINE_READ_FALLBACK || /^Interpretation is not ready/i.test(summary)) return false;
  return item.visibility !== "protected_preview" || objectValue(item.synthesis).qualityReady === true;
}

export function DevelopingStories({ items }: { items: JsonObject[] }) {
  return (
    <details className={styles.developingStories}>
      <summary><strong>Developing stories</strong>{" "}<span>{items.length} on this page · View evidence</span></summary>
      <p>These stories have no ready interpretation. Their recorded evidence and history remain available.</p>
      <ul>{items.map((item, index) => {
        const sources = numberValue(objectValue(item.social).independent_source_count);
        return <li key={textValue(item.storyId) || index}>
          <Link href={`/alpha-threads/${encodeURIComponent(textValue(item.slug))}`}>{textValue(item.title, textValue(objectValue(item.root).label, "Unnamed story"))}</Link>
          <span>{stateLabel(textValue(item.state))}</span>
          <span>{sources === null ? "Attribution unavailable" : `${sources} independent ${sources === 1 ? "source" : "sources"}`}</span>
          <ResearchBrowserTime value={textValue(item.dataAsOf)} />
        </li>;
      })}</ul>
    </details>
  );
}

export function AlphaStoryCard({ item, rank }: { item: JsonObject; rank: number }) {
  const root = objectValue(item.root);
  const social = objectValue(item.social);
  const market = objectValue(item.market);
  const slug = textValue(item.slug);
  const state = textValue(item.state, "seed");
  const decision = objectValue(item.decision);
  const tier = textValue(decision.tier, "observe");
  const sources = numberValue(social.independent_source_count) ?? 0;
  const confidence = numberValue(item.confidence) ?? numberValue(objectValue(decision.metrics).confidence);
  const title = textValue(item.title, textValue(root.label, "Alpha Story"));
  const firstObserved = textValue(item.firstObservedAt);
  const lastChanged = textValue(item.eventAt);
  const dataAsOf = textValue(item.dataAsOf);
  return (
    <article className={styles.storyCard}>
      <StoryStatePanel
        confidence={confidence}
        kind={textValue(root.type, "story")}
        marketAvailable={market.available === true}
        reference={`#${String(rank).padStart(2, "0")}`}
        sources={sources}
        state={stateLabel(state)}
      />
      <div className={styles.storyBody}>
        <header>
          <div><span>{item.visibility === "protected_preview" ? "Research in progress" : tierLabel(tier)}</span><h2>{title}</h2></div>
        </header>
        <p>{textValue(item.summary, "DALPHA is accumulating evidence around this story.")}</p>
        <div className={styles.cardTimeline}>
          <TimelinePoint label="First seen" value={<ResearchBrowserTime value={firstObserved} />} />
          <i aria-hidden="true" />
          <TimelinePoint label="Changed" value={<ResearchBrowserTime value={lastChanged} />} />
          <i aria-hidden="true" />
          <TimelinePoint label="Latest evidence" value={<ResearchBrowserTime value={dataAsOf} />} />
        </div>
      </div>
      <div className={styles.storyAction}>
        {stringArray(item.whyNow)[0] ? <><span>Why it matters now</span><p>{stringArray(item.whyNow)[0]}</p></> : null}
        {slug ? <Link className="link-pill" href={`/alpha-threads/${encodeURIComponent(slug)}`}>Open story</Link> : null}
      </div>
    </article>
  );
}

function TimelinePoint({ label, value }: { label: string; value: ReactNode }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}

function stateLabel(state: string) {
  const value = state.toLowerCase();
  if (value.includes("accelerat")) return "Accelerating";
  if (value.includes("confirm")) return "Confirmed";
  if (value.includes("cool")) return "Cooling";
  if (value.includes("contest")) return "Contested";
  if (value.includes("resum")) return "Resuming";
  if (value.includes("form")) return "Forming";
  return "Seed";
}

function tierLabel(tier: string) {
  if (tier === "confirmed") return "Confirmed intelligence";
  if (tier === "watch") return "Watch closely";
  if (tier === "hold") return "Early evidence";
  return "Observation";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}
