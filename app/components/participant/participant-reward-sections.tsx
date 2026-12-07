import { RewardSignalCard } from "@/app/rewards/reward-signal-card";
import type { JsonObject } from "@/lib/contracts";

import { groupRowsByEpochNumber, rowKey } from "./reward-row-adapters";
import styles from "./participant-profile.module.css";

/**
 * Renders one participant's reward rows grouped exactly like `/rewards`:
 * a flat "Current epoch" list, then "History" grouped by epoch, both using
 * the same `RewardSignalCard` and the same stage-derived statuses. Shared by
 * `/me`, the fixture lab and the lab's real-data page so all stay visually
 * identical to production.
 */
export function ParticipantRewardSections({
  current,
  history,
  online = false,
}: {
  current: JsonObject[];
  history: JsonObject[];
  online?: boolean;
}) {
  const historyGroups = groupRowsByEpochNumber(history);
  return (
    <div className={styles.rewardSections}>
      <section aria-label="Current epoch" className={styles.rewardSection}>
        <header><span>Current epoch</span></header>
        {current.length ? (
          <div className={styles.rewardCardList}>
            {current.map((row, index) => <RewardSignalCard key={rowKey(row, index)} online={online} row={row} />)}
          </div>
        ) : <p className={styles.rewardEmpty}>No posts in the current epoch yet.</p>}
      </section>
      <section aria-label="History" className={styles.rewardSection}>
        <header><span>History</span></header>
        {historyGroups.length ? historyGroups.map((group) => (
          <div className={styles.epochGroup} key={group.epochNumber ?? "unassigned"}>
            <div className={styles.epochDivider}>
              <span>{group.epochNumber === null ? "Earlier posts" : `Epoch ${group.epochNumber}`}</span>
            </div>
            <div className={styles.rewardCardList}>
              {group.items.map((row, index) => <RewardSignalCard key={rowKey(row, index)} online={online} row={row} />)}
            </div>
          </div>
        )) : <p className={styles.rewardEmpty}>No history yet.</p>}
      </section>
    </div>
  );
}
