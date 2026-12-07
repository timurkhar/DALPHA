import {
  Flame,
  MessageSquareText,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { ListIcon, SquaresFourIcon } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { publicApiFetchOrNull } from "@/lib/api";
import {
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
  type PublicCollection,
} from "@/lib/contracts";
import styles from "./hot-motion.module.css";
import { MotionCard } from "./motion-card";
import { MotionRow } from "./motion-row";

type MotionLayout = "cards" | "list";

export const revalidate = 60;
export const metadata: Metadata = { title: "Hot Motion" };

export default async function HotMotionPage({
  searchParams,
}: {
  searchParams: Promise<{ focus?: string; layout?: string }>;
}) {
  const { focus = "", layout: requestedLayout = "" } = await searchParams;
  const layout: MotionLayout = requestedLayout === "list" ? "list" : "cards";
  const data = await publicApiFetchOrNull<PublicCollection>(
    "/api/public/v1/radar/tokens?limit=100&windowHours=120",
    { revalidateSeconds: 60, staleIfErrorSeconds: 300, timeoutMs: 12_000 },
  );
  // The read model still ranks 100 assets and computes their shares against the
  // same cohort. This only bounds the public card/list presentation.
  const motions = (data?.items ?? []).filter((motion) =>
    isConfirmedMotion(motion) && (numberValue(motion.attentionShare) ?? 0) >= 0.5,
  ).slice(0, 50);
  const focusKey = focus.replace(/^\$/, "").toLowerCase();
  const selected = motions.find((motion) =>
    [motion.entityKey, motion.ticker, motion.title, motion.displayName]
      .some((value) => textValue(value).replace(/^\$/, "").toLowerCase() === focusKey),
  ) ?? motions[0] ?? null;
  const maxScore = Math.max(0, ...motions.map((motion) => numberValue(motion.attentionShare) ?? 0));
  const newCount = motions.filter((motion) => textValue(motion.state).toLowerCase().includes("new")).length;
  const mentionCount = motions.reduce((sum, motion) => sum + (numberValue(motion.mentions) ?? 0), 0);

  return (
    <div className={`page-content hot-motion-page ${styles.page}`}>
      <section className={styles.overview}>
        <div className={styles.heroRow}>
          <div className={styles.heroCopy}>
            <h1>Hot Motion</h1>
            <p>See which tokens are gaining attention across independent sources right now.</p>
          </div>
          <div className={styles.liveState} data-online={data ? "true" : "false"}>
            <span className={styles.livePulse} aria-hidden="true" data-motion-preference="on"><i /><i /><i /><i /></span>
            <div>
              <strong>{data ? "Scanning token attention" : "Updates unavailable"}</strong>
            </div>
          </div>
        </div>
        <div className={styles.summary} aria-label="Hot Motion summary">
          <SummaryMetric icon={<ShieldCheck size={17} />} label="Tokens" value={data ? motions.length : null} />
          <SummaryMetric icon={<Flame size={17} />} label="New movers" value={data ? newCount : null} />
          <SummaryMetric icon={<MessageSquareText size={17} />} label="Mentions" value={data ? mentionCount : null} />
          <SummaryMetric icon={<Radio size={17} />} label="Top attention" value={data ? `${formatNumber(maxScore)}%` : null} />
        </div>
      </section>

      {motions.length ? (
        <section className={styles.board}>
          <header className={styles.sectionHead}>
            <div>
              <span>Moving now</span>
            </div>
            <div className={styles.sectionTools}>
              <div aria-label="Hot Motion layout" className={styles.layoutSwitch} role="group">
                <Link
                  aria-current={layout === "cards" ? "true" : undefined}
                  aria-label="Show tokens as cards"
                  href={motionLayoutHref("cards", focus)}
                >
                  <SquaresFourIcon aria-hidden="true" size={13} /> Cards
                </Link>
                <Link
                  aria-current={layout === "list" ? "true" : undefined}
                  aria-label="Show tokens as a list"
                  href={motionLayoutHref("list", focus)}
                >
                  <ListIcon aria-hidden="true" size={13} /> List
                </Link>
              </div>
            </div>
          </header>
          {layout === "list" ? (
            <div aria-hidden="true" className={styles.rowHead}>
              <span>#</span>
              <span>Token</span>
              <span>Attention</span>
              <span>Source change</span>
              <span>Sources</span>
              <span>Mentions</span>
              <span>Last evidence</span>
              <span />
            </div>
          ) : null}
          <div className={layout === "list" ? styles.rows : styles.grid} data-layout={layout}>
            {motions.map((motion, index) => (layout === "list"
              ? <MotionRow
                  active={motion === selected}
                  key={textValue(motion.entityKey, String(index))}
                  motion={motion}
                  rank={index + 1}
                />
              : <MotionCard
                  active={motion === selected}
                  key={textValue(motion.entityKey, String(index))}
                  motion={motion}
                  rank={index + 1}
                />))}
          </div>
        </section>
      ) : (
        <section className={styles.empty}>
          <Flame size={21} />
          <strong>{data ? "No confirmed token is moving enough to rank" : "Hot Motion is temporarily unavailable"}</strong>
          <p>{data ? "The board will refill when a resolved token gains measurable attention." : "The last known state is not treated as a zero-signal window."}</p>
        </section>
      )}

    </div>
  );
}

function motionLayoutHref(layout: MotionLayout, focus: string) {
  const search = new URLSearchParams();
  if (focus) search.set("focus", focus);
  if (layout === "list") search.set("layout", "list");
  const query = search.toString();
  return query ? `/hot-motion?${query}` : "/hot-motion";
}

function SummaryMetric({ icon, label, value }: { icon: ReactNode; label: string; value: number | string | null }) {
  return <div className={styles.summaryMetric}>{icon}<strong>{value === null ? "—" : typeof value === "number" ? formatNumber(value) : value}</strong><span>{label}</span></div>;
}

function isConfirmedMotion(motion: JsonObject) {
  const object = objectValue(motion.object);
  return textValue(object.kind) === "token" && Boolean(textValue(object.key));
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}
