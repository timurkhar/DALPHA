import { BroadcastIcon, ChartLineUpIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import type { Metadata } from "next";

import { MaterialLiveState } from "@/components/material-live-state";
import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";
import { publicApiFetchOrNull } from "@/lib/api";

import { radarPeriod } from "./radar-card";
import { SocialRadarTopicMap, type LiveTopic } from "./topic-map";
import styles from "./social-radar.module.css";

export const revalidate = 15;
export const metadata: Metadata = { title: "Social Radar" };

type TopicMapPayload = {
  contract: "public_social_radar_topic_map_v1";
  availability: "available";
  windowMinutes: number;
  complete: boolean;
  totalMentions: number | null;
  otherMentions: number | null;
  topics: LiveTopic[];
};

export default async function SocialRadarPage({ searchParams }: {
  searchParams: Promise<{ period?: string }>;
}) {
  const params = await searchParams;
  const period = [30, 120, 360].includes(Number(params.period)) ? Number(params.period) : 360;
  const payload = await publicApiFetchOrNull<TopicMapPayload>(
    `/api/public/v1/radar/topic-map?period=${period}`,
    { revalidateSeconds: 15, timeoutMs: 10_000, staleIfErrorSeconds: 0 },
  );
  const available = payload?.contract === "public_social_radar_topic_map_v1"
    && payload.availability === "available" && payload.windowMinutes === period;
  const topics = available ? payload.topics : [];

  return <div className={"page-content social-radar-page " + styles.page}>
    <section className={styles.overview}><div className={styles.heroRow}>
      <div className={styles.heroCopy}>
        <span className={styles.eyebrow}><ChartLineUpIcon size={13} /> Social attention</span>
        <h1>Social Radar</h1>
      </div>
      <MaterialLiveState
        detail={available ? "" : "Topic map is temporarily unavailable"}
        icon={<BroadcastIcon size={16} />}
        online={available}
        title={!available ? "Radar unavailable" : "Topics"}
      />
    </div></section>
    <section className={styles.controls} aria-label="Observation window">
      <span className={styles.researchCount}>Timeframe</span>
      <nav className={styles.periodTabs} aria-label="Window length">{[30, 120, 360].map((minutes) => <Link
        key={minutes}
        href={`/social-radar?period=${minutes}`}
        className={period === minutes ? styles.active : undefined}
        aria-current={period === minutes ? "page" : undefined}
      >{radarPeriod(minutes)}</Link>)}</nav>
    </section>
    {available ? <section className={styles.overview}>
      <SocialRadarTopicMap
        key={period}
        topics={topics}
        complete={payload.complete}
        otherMentions={payload.otherMentions}
        period={period}
      />
    </section> : <section className={styles.empty}>
      <BroadcastIcon size={26} aria-hidden="true" />
      <div><strong>Social Radar is updating</strong><p>The current topic map is not available yet.</p></div>
    </section>}
    <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / SOCIAL ATTENTION" />
  </div>;
}
