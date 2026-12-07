"use client";

import { ListIcon, SquaresFourIcon, TrophyIcon, XLogoIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";

import { EntityAvatar } from "@/components/entity-avatar";
import { TrenchRating } from "@/components/trench-rating";
import {
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
  type PublicCollection,
} from "@/lib/contracts";

import { SourceRankCard } from "./source-rank-card";
import styles from "./leaderboard.module.css";

type AccountLeaderboardPayload = PublicCollection & {
  metrics?: JsonObject;
  pagination?: JsonObject;
  query?: string;
  windowDays?: number;
};
type LeaderboardLayout = "list" | "cards";

export function AccountLeaderboardClient({
  initialLayout,
  initialQuery,
  payload,
}: {
  initialLayout: LeaderboardLayout;
  initialQuery: string;
  payload: AccountLeaderboardPayload | null;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [layout, setLayout] = useState<LeaderboardLayout>(initialLayout);
  const rows = payload?.items ?? [];
  const pagination = objectValue(payload?.pagination);
  const currentPage = numberValue(pagination.page) ?? 1;
  const totalPages = numberValue(pagination.totalPages) ?? 1;
  const totalItems = numberValue(pagination.totalItems) ?? rows.length;

  function selectLayout(nextLayout: LeaderboardLayout) {
    setLayout(nextLayout);
    replaceLeaderboardUrl(query.trim().slice(0, 120), nextLayout);
  }

  return (
    <section className={`panel ${styles.panel} ${styles.leaderboardPanel}`}>
      <header className={styles.tableCommand}>
        <div>
          {payload ? null : <span>RANKINGS TEMPORARILY UNAVAILABLE</span>}
          <h2>Callers</h2>
        </div>
        <div className={styles.commandTools}>
          <form action="/leaderboard" className={styles.searchRail} method="get">
            <input
              aria-label="Search caller accounts"
              name="q"
              onChange={(event) => setQuery(event.target.value.slice(0, 120))}
              placeholder="Search account or @handle…"
              value={query}
            />
            {layout === "cards" ? <input name="layout" type="hidden" value="cards" /> : null}
            <button type="submit">SEARCH</button>
          </form>
          <div aria-label="Leaderboard layout" className={styles.layoutSwitch} role="group">
            <button aria-label="Show ranked accounts as a list" aria-pressed={layout === "list"} onClick={() => selectLayout("list")} type="button">
              <ListIcon aria-hidden="true" size={14} /> List
            </button>
            <button aria-label="Show ranked accounts as cards" aria-pressed={layout === "cards"} onClick={() => selectLayout("cards")} type="button">
              <SquaresFourIcon aria-hidden="true" size={14} /> Cards
            </button>
          </div>
        </div>
      </header>
      {!payload ? (
        <div className={styles.rankingNotice} role="status">
          <strong>Rankings are temporarily unavailable</strong>
          <span>Account coverage remains visible above. Rankings will return when the evidence read is available.</span>
        </div>
      ) : null}
      {layout === "list" ? (
        <div aria-hidden="true" className={styles.tableHead}>
          <span>#</span>
          <span className={styles.sourceHead}>Source</span>
          <span className={styles.metricHead}>Score</span>
          <span className={styles.metricHead}>Best call</span>
          <span className={styles.metricHead} title="Calls that reached at least 10% above the call price">Win rate</span>
          <span className={styles.metricHead}>First touch</span>
          <span className={styles.metricHead}>Calls</span>
        </div>
      ) : null}
      {rows.length ? (
        <div
          aria-label="Account source leaderboard"
          className={layout === "cards" ? styles.leaderCards : styles.leaderRows}
          data-layout={layout}
        >
          {rows.map((row, index) => layout === "cards"
            ? <SourceRankCard key={textValue(row.actorKey) || index} row={row} />
            : <SourceRankRow key={textValue(row.actorKey) || index} row={row} />)}
        </div>
      ) : (
        <div className={styles.emptyRows}>
          {query ? `No caller account matches “${query}”.` : "No caller account evidence is available yet."}
        </div>
      )}
      <footer className={styles.paginationFooter}>
        <span>{displayNumber(totalItems)} matching accounts</span>
        <nav aria-label="Account leaderboard pagination">
          {currentPage > 1 ? <Link className="link-pill" href={leaderboardHref(currentPage - 1, initialQuery, layout)}>Previous</Link> : <span aria-disabled="true" className={styles.paginationUnavailable}>Previous</span>}
          <strong aria-label={`Page ${currentPage} of ${totalPages}`}>{displayNumber(currentPage)} / {displayNumber(totalPages)}</strong>
          {currentPage < totalPages ? <Link className="link-pill" href={leaderboardHref(currentPage + 1, initialQuery, layout)}>Next</Link> : <span aria-disabled="true" className={styles.paginationUnavailable}>Next</span>}
        </nav>
      </footer>
    </section>
  );
}

function SourceRankRow({ row }: { row: JsonObject }) {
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
      className={`${styles.leaderRow} ${isRanked && rank <= 3 ? styles.topRank : ""}`}
      href={`/accounts/${encodeURIComponent(handle)}`}
      title={`Open @${handle} account dossier`}
    >
      <strong className={styles.leaderRank}>
        {isRanked && rank <= 3 ? <TrophyIcon aria-hidden="true" size={11} /> : null}
        {displayNumber(row.rank)}
      </strong>
      <EntityAvatar className={styles.leaderAvatar} imageUrl={textValue(row.profileImageUrl)} label={handle.slice(0, 2).toUpperCase()} seed={`account:${handle}`} shape="circle" />
      <span className={styles.leaderIdentity}>
        <b title={displayName}>{displayName}</b>
        <small className={styles.identityHandle} title={`@${handle}`}><XLogoIcon aria-hidden="true" size={10} /> @{handle}</small>
        <small className={styles.identityContext}>{primaryRole} · {isRanked ? `${percent(row.firstTouchRate)} first-touch coverage` : "Awaiting first outcome"}</small>
      </span>
<span className={styles.leaderScore}><strong title={isRanked ? undefined : "No rating has been published yet"}>{isRanked ? score(sourceScore) : "—"}</strong><TrenchRating compact tone={isRanked && rank <= 3 ? "podium" : "account"} value={boundedScore} /></span>
      <span className={`${styles.leaderMetric} ${styles.performanceMetric}`} data-tone={multipleTone(bestMultiple)}><b>{multiple(bestMultiple)}</b></span>
      <span className={styles.leaderMetric}><b>{percent(row.winRate)}</b></span>
      <span className={styles.leaderMetric}><b>{percent(row.firstTouchRate)}</b></span>
      <span className={styles.leaderMetric}><b>{displayNumber(row.observedCalls ?? row.eligibleCalls)}</b></span>
    </Link>
  );
}

function replaceLeaderboardUrl(query: string, layout: LeaderboardLayout) {
  const search = new URLSearchParams(window.location.search);
  if (query) search.set("q", query); else search.delete("q");
  search.delete("page");
  if (layout === "cards") search.set("layout", "cards"); else search.delete("layout");
  const suffix = search.toString();
  window.history.replaceState(null, "", suffix ? `/leaderboard?${suffix}` : "/leaderboard");
}

function leaderboardHref(page: number, query: string, layout: LeaderboardLayout) {
  const search = new URLSearchParams();
  if (query) search.set("q", query);
  if (layout === "cards") search.set("layout", "cards");
  if (page > 1) search.set("page", String(page));
  const suffix = search.toString();
  return suffix ? `/leaderboard?${suffix}` : "/leaderboard";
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
