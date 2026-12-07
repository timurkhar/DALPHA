import Link from "next/link";

import { EntityAvatar } from "@/components/entity-avatar";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";

import styles from "./leaderboard.module.css";

export function RewardContributorLeaderboard({ payload }: { payload: JsonObject | null }) {
  const available = payload !== null && textValue(payload.availability) === "available";
  const contributors = arrayValue(payload?.contributors).map(objectValue);
  return (
    <section className={`panel ${styles.panel} ${styles.leaderboardPanel}`}>
      <header className={styles.tableCommand}>
        <div>
          <span>{available ? "ACTIVE REWARD REVISION" : "REWARD RANKING TEMPORARILY UNAVAILABLE"}</span>
          <h2>Community contributors</h2>
        </div>
        <p className={styles.trackBoundary}>Contribution activity is ranked separately from Source Alpha call performance.</p>
      </header>
      {!available ? (
        <div className={styles.rankingNotice} role="status">
          <strong>Contributor ranking is temporarily unavailable.</strong>
        </div>
      ) : null}
      {available && contributors.length ? (
        <div aria-label="DALPHA contributor leaderboard" className={styles.rewardRows}>
          <div aria-hidden="true" className={styles.rewardHead}>
            <span>#</span><span>Contributor</span><span>Observed</span><span>Paid items</span><span>Paid SOL</span>
          </div>
          {contributors.map((row, index) => <RewardContributorRow index={index + 1} key={textValue(row.actorKey, String(index))} row={row} />)}
        </div>
      ) : available ? <div className={styles.emptyRows}>No public contributors to show yet.</div> : null}
    </section>
  );
}

function RewardContributorRow({ index, row }: { index: number; row: JsonObject }) {
  const handle = textValue(row.handle).replace(/^@/, "");
  const actorKey = textValue(row.actorKey, "unknown contributor");
  const identity = <>
    <EntityAvatar className={styles.rewardAvatar} imageUrl={null} label={(handle || actorKey).slice(0, 2).toUpperCase()} seed={`reward:${actorKey}`} shape="circle" />
    <span><strong>{handle ? `@${handle}` : actorKey}</strong><small>DALPHA contribution evidence</small></span>
  </>;
  return (
    <article className={styles.rewardRow}>
      <b>{String(index).padStart(2, "0")}</b>
      {handle ? <Link className={styles.rewardIdentity} href={`/accounts/${encodeURIComponent(handle)}`}>{identity}</Link> : <div className={styles.rewardIdentity}>{identity}</div>}
      <strong>{display(row.observedCount)}</strong>
      <strong>{display(row.paidCount)}</strong>
      <strong>{sol(row.paidLamports)}</strong>
    </article>
  );
}

function display(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : new Intl.NumberFormat("en-US").format(number);
}

function sol(value: unknown) {
  const lamports = numberValue(value);
  return lamports === null ? "—" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(lamports / 1_000_000_000)} SOL`;
}
