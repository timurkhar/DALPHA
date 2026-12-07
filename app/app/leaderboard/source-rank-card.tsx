"use client";

import { TrophyIcon, XLogoIcon } from "@phosphor-icons/react";
import Link from "next/link";

import { EntityAvatar } from "@/components/entity-avatar";
import { TrenchRating } from "@/components/trench-rating";
import {
  numberValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

import styles from "./leaderboard.module.css";

export function SourceRankCard({ row }: { row: JsonObject }) {
  const handle = textValue(row.handle);
  const rank = numberValue(row.rank) ?? 0;
  const displayName = textValue(row.displayName, `@${handle}`);
  const primaryRole = publicRoleLabel(textValue(row.primaryRole));
  const sourceScore = numberValue(row.sourceScore);
  const bestMultiple = numberValue(row.bestMultiple);
  const isRanked = sourceScore !== null;
  const boundedScore = sourceScore === null ? null : Math.max(0, Math.min(100, sourceScore));
  return (
    <Link
      className={styles.leaderCard}
      data-rank={rank}
      data-rank-tier={!isRanked ? "unrated" : rank <= 3 ? "podium" : rank <= 10 ? "top-ten" : "ranked"}
      href={`/accounts/${encodeURIComponent(handle)}`}
      title={`Open @${handle} account dossier`}
    >
      <header className={styles.cardHeader}>
        <strong className={styles.cardRank}>
          {isRanked && rank <= 3 ? <TrophyIcon aria-hidden="true" size={12} /> : null}
          <span>{isRanked ? `#${displayNumber(row.rank)}` : "UNRATED"}</span>
        </strong>
        <EntityAvatar className={styles.cardAvatar} imageUrl={textValue(row.profileImageUrl)} label={handle.slice(0, 2).toUpperCase()} seed={`account:${handle}`} shape="circle" />
        <span className={styles.cardIdentity}>
          <b title={displayName}>{displayName}</b>
          <small title={`@${handle}`}><XLogoIcon aria-hidden="true" size={10} /> @{handle}</small>
          <small className={styles.cardIdentityContext} data-risk="unknown">
            <strong>{primaryRole}</strong>
            <span>{isRanked ? `${percent(row.firstTouchRate)} first-touch coverage` : "Awaiting first outcome"}</span>
          </small>
        </span>
      </header>

      <section className={styles.cardScore}>
        <header className={styles.cardScoreHeader}>
<span>Trench rating<small>Call reputation</small></span>
          <strong title={isRanked ? undefined : "No rating has been published yet"}>{isRanked ? score(sourceScore) : "—"}<small>{isRanked ? "/ 100" : " unrated"}</small></strong>
        </header>
        <div className={styles.cardSpectrum} data-measured={boundedScore !== null}>
          <TrenchRating tone={isRanked && rank <= 3 ? "podium" : "account"} value={boundedScore} />
          <footer><span>Weak</span><strong>{sourceScore === null ? "Unrated" : `Score ${score(sourceScore)}`}</strong><span>Strong</span></footer>
        </div>
      </section>

      <dl className={styles.cardMetrics}>
        <div className={styles.performanceMetric} data-tone={multipleTone(bestMultiple)}><dt>Best call</dt><dd>{multiple(bestMultiple)}</dd></div>
        <div><dt title="Calls that reached at least 10% above the call price">Win rate</dt><dd>{percent(row.winRate)}</dd></div>
        <div><dt>Calls</dt><dd>{displayNumber(row.observedCalls ?? row.eligibleCalls)}</dd></div>
      </dl>
      <footer className={styles.cardFooter}>
        <span>{textValue(row.rankingWindow, "all")} history</span>
        <strong>Open dossier</strong>
      </footer>
    </Link>
  );
}

function displayNumber(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(number);
}

function score(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : number.toFixed(1);
}

function multiple(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : `${number.toFixed(2)}×`;
}

function percent(value: unknown) {
  const number = numberValue(value);
  if (number === null) return "—";
  return `${Math.round(number <= 1 ? number * 100 : number)}%`;
}

function multipleTone(value: number | null) {
  if (value === null || Math.abs(value - 1) < .0005) return "neutral";
  return value > 1 ? "positive" : "negative";
}

function publicRoleLabel(value: string) {
  const normalized = value.trim().toLowerCase().replace(/[-\s]+/g, "_");
  const labels: Record<string, string> = {
    caller: "Caller",
    developer: "Builder",
    founder: "Founder",
    project: "Project account",
    researcher: "Researcher",
    shiller: "Tracked account",
    farmer: "Tracked account",
    observed_source: "Tracked account",
    observed_participant: "Tracked account",
  };
  return labels[normalized] ?? "Tracked account";
}
