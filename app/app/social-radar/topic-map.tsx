"use client";

import { useState, type CSSProperties } from "react";

import styles from "./topic-map-preview.module.css";

export type LiveTopic = {
  key: string;
  label: string;
  mentions: number;
  voices?: number;
  sharePercent: number | null;
};

const positions: Record<number, { x: number; y: number }[]> = {
  1: [{ x: 50, y: 50 }],
  2: [{ x: 40, y: 51 }, { x: 59, y: 47 }],
  3: [{ x: 34, y: 45 }, { x: 52, y: 37 }, { x: 65, y: 64 }],
  4: [{ x: 28, y: 42 }, { x: 45, y: 35 }, { x: 63, y: 45 }, { x: 49, y: 70 }],
  5: [{ x: 25, y: 41 }, { x: 43, y: 32 }, { x: 61, y: 39 }, { x: 37, y: 69 }, { x: 57, y: 72 }],
  6: [{ x: 22, y: 39 }, { x: 40, y: 30 }, { x: 58, y: 37 }, { x: 76, y: 46 }, { x: 35, y: 70 }, { x: 57, y: 73 }],
  7: [{ x: 21, y: 36 }, { x: 39, y: 27 }, { x: 57, y: 34 }, { x: 76, y: 42 }, { x: 27, y: 71 }, { x: 47, y: 71 }, { x: 67, y: 75 }],
  8: [{ x: 20, y: 33 }, { x: 39, y: 24 }, { x: 58, y: 31 }, { x: 77, y: 43 }, { x: 22, y: 69 }, { x: 41, y: 68 }, { x: 60, y: 73 }, { x: 78, y: 78 }],
};

function bubbleSize(mentions: number) {
  return Math.min(182, Math.max(122, Math.round(90 + Math.sqrt(Math.max(0, mentions)) * 24)));
}

export function SocialRadarTopicMap({ topics, complete, otherMentions, period }: {
  topics: LiveTopic[];
  complete: boolean;
  otherMentions: number | null;
  period: number;
}) {
  const [selectedKey, setSelectedKey] = useState(topics[0]?.key ?? "");
  const selected = topics.find((topic) => topic.key === selectedKey) ?? topics[0];
  const layout = positions[Math.min(topics.length, 8)] ?? positions[8];

  return <section className={styles.mapSection} aria-label="Social Radar topics">
    <div className={styles.mapHeading}>
      <div><h2>Topics</h2><small>{complete ? "Share of topic mentions" : "Topic mentions"}</small></div>
      {selected ? <p aria-live="polite"><strong>{selected.label}</strong>
        <span>{selected.mentions} posts</span>
        {typeof selected.voices === "number" && Number.isFinite(selected.voices) ? <span>{selected.voices} voices</span> : null}
        {selected.sharePercent !== null && Number.isFinite(selected.sharePercent) && topics.length > 1
          ? <span>{selected.sharePercent}%</span> : null}
        <span>{period < 60 ? `${period}m` : `${period / 60}h`}</span>
      </p> : null}
    </div>
    {topics.length ? <ul aria-label="Choose a topic" className={styles.topicMap} data-count={topics.length}>
      {topics.slice(0, 8).map((topic, index) => {
        const position = layout[index];
        const style = {
          "--bubble-size": `${bubbleSize(topic.mentions)}px`,
          "--bubble-font-size": topic.label.length > 12 ? "12px" : "18px",
          "--bubble-x": `${position.x}%`,
          "--bubble-y": `${position.y}%`,
        } as CSSProperties;
        const metric = topics.length < 2 || topic.sharePercent === null ? `${topic.mentions} posts` : `${topic.sharePercent}%`;
        return <li key={topic.key} style={style}><button
          aria-label={`${topic.label}, ${topic.mentions} posts${topics.length < 2 || topic.sharePercent === null ? "" : `, ${topic.sharePercent} percent of topic mentions`}`}
          aria-pressed={selected?.key === topic.key}
          className={styles.bubble}
          data-selected={selected?.key === topic.key}
          onClick={() => setSelectedKey(topic.key)}
          type="button"
        ><span className={styles.bubbleName} title={topic.label}>{topic.label}</span><span className={styles.bubbleShare}>{metric}</span></button></li>;
      })}
    </ul> : <p className={styles.empty}>No shared topics in this window yet.</p>}
    {complete && otherMentions ? <p className={styles.remainder}>Other topics · {otherMentions} mentions</p> : null}
  </section>;
}
