"use client";

import { ClockCounterClockwiseIcon, TimerIcon, XLogoIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { RewardSignalCard } from "@/app/rewards/reward-signal-card";
import { SemanticBadge } from "@/components/product-ui/product-ui";
import { SignalTimestamp } from "@/components/product-ui/signal-timestamp";
import { SurfaceModeTabButton, SurfaceModeTabs } from "@/components/surface-mode-tabs";
import { useBrowserTimeZone } from "@/lib/browser-time";
import type { PostClaim } from "@/lib/participant-contract";

import { claimPresentation, shortPostPath, type ParticipantActivity as ActivitySplit } from "./participant-v2-model";
import { rowKey } from "./reward-row-adapters";
import styles from "./participant-page-v2.module.css";

type ActivityTab = "epoch" | "history";

/**
 * The participant's activity in two views. "This epoch" holds what is still
 * moving: web submissions being checked or sent this epoch, reward cards in
 * review for the running epoch, and cards still in review from an earlier
 * one. "History" holds settled reward cards by epoch, then older
 * submissions. Reward cards are the `/rewards` `RewardSignalCard` in its
 * participant variant (post link only, columns sized by the card's width).
 */
export function ParticipantActivityPanel({
  activity,
  cashtag,
  className = "",
  intentHref,
  onPasteLink,
  online,
}: {
  activity: ActivitySplit;
  cashtag: string;
  className?: string;
  intentHref: string | null;
  /** Focuses the post composer; absent while submitting posts is paused. */
  onPasteLink?: () => void;
  online: boolean;
}) {
  const epochLabel = activity.currentEpochNumber === null ? "Running epoch" : `Epoch ${format(activity.currentEpochNumber)}`;
  const epochItems = activity.current.length + activity.stillInReview.length + activity.currentClaims.length;
  const historyEpochs = activity.history.filter((group) => group.epochNumber !== null).length;
  const historyItems = activity.historyRowCount + activity.earlierClaims.length;
  // Open on History when nothing is moving this epoch but earlier rewards exist, so the first view is never an empty box.
  const [tab, setTab] = useState<ActivityTab>(epochItems === 0 && historyItems > 0 ? "history" : "epoch");

  return (
    <section aria-labelledby="participant-activity-title" className={`${styles.cell} ${className}`.trim()}>
      <header className={styles.cellHeader}>
        <div>
          <span className={styles.eyebrow}>Your activity</span>
          <h2 id="participant-activity-title">Posts and rewards</h2>
        </div>
        <SurfaceModeTabs ariaLabel="Activity views" className={styles.activityTabs}>
          <SurfaceModeTabButton
            active={tab === "epoch"}
            icon={<TimerIcon aria-hidden="true" size={16} />}
            label="This epoch"
            note={`${epochLabel} · ${epochItems ? `${format(epochItems)} in progress` : "nothing yet"}`}
            onClick={() => setTab("epoch")}
          />
          <SurfaceModeTabButton
            active={tab === "history"}
            icon={<ClockCounterClockwiseIcon aria-hidden="true" size={16} />}
            label="History"
            note={historyEpochs ? `${countLabel(historyEpochs, "closed epoch")}` : historyItems ? "Earlier submissions" : "Nothing yet"}
            onClick={() => setTab("history")}
          />
        </SurfaceModeTabs>
      </header>

      {tab === "epoch" ? (
        <div className={styles.activityBody}>
          {activity.currentClaims.length ? (
            <>
              <div className={styles.groupLabel}>Submitted from this page</div>
              <ClaimRows cashtag={cashtag} claims={activity.currentClaims} />
            </>
          ) : null}
          {activity.current.length ? (
            <>
              <div className={styles.groupLabel}>{epochLabel} · in review</div>
              <div className={styles.cardList}>
                {activity.current.map((row, index) => <RewardSignalCard key={rowKey(row, index)} online={online} row={row} variant="participant" />)}
              </div>
            </>
          ) : null}
          {activity.stillInReview.length ? (
            <>
              <div className={styles.groupLabel}>Still in review · from earlier epochs</div>
              <div className={styles.cardList}>
                {activity.stillInReview.map((row, index) => <RewardSignalCard key={rowKey(row, index)} online={online} row={row} variant="participant" />)}
              </div>
            </>
          ) : null}
          {epochItems === 0 ? (
            <div className={styles.empty}>
              <strong>{activity.currentEpochNumber === null ? "Nothing in this epoch yet" : `Nothing in epoch ${format(activity.currentEpochNumber)} yet`}</strong>
              {/* One string: SWC drops the space after an expression when the text runs onto a second line. */}
              <p>{`Post about DALPHA on X with ${cashtag} or its contract address, then submit the link. It shows up here while it's checked, and counted posts carry their reward.`}</p>
              <div className={styles.emptyActions}>
                {intentHref ? (
                  <a className={styles.control} href={intentHref} rel="noreferrer" target="_blank">Write a post on X</a>
                ) : null}
                {onPasteLink ? <button className={styles.control} onClick={onPasteLink} type="button">Paste a link</button> : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className={styles.activityBody}>
          {activity.history.map((group) => (
            <div className={styles.activityBody} key={group.epochNumber ?? "earlier"}>
              <div className={styles.groupLabel}>{group.epochNumber === null ? "Earlier posts" : `Epoch ${format(group.epochNumber)}`}</div>
              <div className={styles.cardList}>
                {group.items.map((row, index) => <RewardSignalCard key={rowKey(row, index)} online={online} row={row} variant="participant" />)}
              </div>
            </div>
          ))}
          {activity.earlierClaims.length ? (
            <>
              <div className={styles.groupLabel}>Submitted from this page</div>
              <ClaimRows cashtag={cashtag} claims={activity.earlierClaims} />
            </>
          ) : null}
          {historyItems === 0 ? (
            <div className={styles.empty}>
              <strong>No closed epochs yet</strong>
              <p>When an epoch with one of your posts closes, the post and its reward are listed here, newest first.</p>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function ClaimRows({ cashtag, claims }: { cashtag: string; claims: PostClaim[] }) {
  return (
    <ul aria-label="Posts submitted from this page" className={styles.claimRows}>
      {claims.map((claim) => {
        const presentation = claimPresentation(claim, cashtag);
        return (
          <li className={styles.claimRow} key={claim.requestId}>
            <span className={styles.claimPost}>
              <XLogoIcon aria-hidden="true" size={12} />
              <a href={claim.url} rel="noopener noreferrer" target="_blank" title="Open the post on X">{shortPostPath(claim.url)}</a>
            </span>
            <span className={styles.claimChip}>
              <SemanticBadge motion={presentation.chip === "Checking" ? "live" : undefined} tone={presentation.tone}>{presentation.chip}</SemanticBadge>
            </span>
            <span className={styles.claimReason}>{presentation.reason}</span>
            <ClaimTime value={claim.createdAt} />
          </li>
        );
      })}
    </ul>
  );
}

/** The reward card's time format (browser time zone, then how long ago), so rows and cards read alike. */
function ClaimTime({ value }: { value: string }) {
  const timeZone = useBrowserTimeZone();
  const parsed = new Date(value);
  const absolute = Number.isNaN(parsed.getTime())
    ? "time unavailable"
    : new Intl.DateTimeFormat("en-US", { day: "2-digit", hour: "2-digit", minute: "2-digit", month: "short", timeZone }).format(parsed);
  return <SignalTimestamp absolute={absolute} className={styles.claimWhen} value={value} />;
}

function format(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function countLabel(count: number, noun: string): string {
  return `${format(count)} ${count === 1 ? noun : `${noun}s`}`;
}
