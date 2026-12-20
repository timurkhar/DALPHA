import { numberValue, textValue, type JsonObject } from "@/lib/contracts";
import { currentRewardRows } from "@/app/rewards/reward-epoch-clock";

/**
 * `/rewards` (community-rewards.tsx) merges its `queue` and `transactions`
 * arrays with a private, unexported function before rendering `RewardSignalCard`.
 * This is a read-only reimplementation of that exact merge (queue rows plus
 * their matching-by-`candidateId` or unmatched transaction, each transaction
 * marking its row "paid"), kept here so a participant view can reuse the same
 * reward-row shape and the same card without editing `app/rewards`.
 */
export function mergeQueueAndTransactions(queue: JsonObject[], transactions: JsonObject[]): JsonObject[] {
  const rows = queue.map((row) => ({ ...row }));
  const byCandidate = new Map<string, number>();
  rows.forEach((row, index) => {
    const candidateId = textValue(row.candidateId);
    if (candidateId) byCandidate.set(candidateId, index);
  });
  for (const transaction of transactions) {
    const candidateId = textValue(transaction.candidateId);
    const index = candidateId ? byCandidate.get(candidateId) : undefined;
    if (index === undefined) {
      rows.push({ ...transaction, stage: "paid" });
      continue;
    }
    rows[index] = { ...rows[index], ...transaction, signal: rows[index].signal, stage: "paid" };
  }
  return rows;
}

export function rowMatchesHandle(row: JsonObject, handle: string): boolean {
  const target = handle.trim().toLowerCase().replace(/^@/, "");
  if (!target) return false;
  const rowHandle = textValue(row.handle).trim().toLowerCase().replace(/^@/, "");
  const actorKey = textValue(row.actorKey).trim().toLowerCase();
  return rowHandle === target || actorKey === `x:${target}` || actorKey === `actor:x:${target}`;
}

/** Stable React list key for a reward row; falls back to a positional key only when a row carries none of the usual ids. */
export function rowKey(row: JsonObject, fallbackIndex: number): string {
  return textValue(row.itemId) || textValue(row.paymentId) || textValue(row.candidateId) || `reward-row-${fallbackIndex}`;
}

/**
 * Splits merged rows into "Current epoch" (the same `currentRewardRows` stage
 * set as `/rewards`, narrowed to the active epoch number) and "History" (the
 * complement). `/rewards` itself defines "history" only for rows carrying a
 * finalized `epochId`, which is a payout-ledger concept; a personal profile
 * needs every one of the participant's own rows to land somewhere, so this
 * adaptation treats "not currently in review" as history instead of dropping
 * awaiting-wallet/ready-for-payout rows that have no `epochId` yet.
 */
export function splitCurrentAndHistory(
  rows: JsonObject[],
  currentEpochNumber: number | null,
): { current: JsonObject[]; history: JsonObject[] } {
  const current = currentEpochNumber === null
    ? []
    : currentRewardRows(rows).filter((row) => numberValue(row.epochNumber) === currentEpochNumber);
  const currentSet = new Set(current);
  const history = rows.filter((row) => !currentSet.has(row));
  return { current, history };
}

export function groupRowsByEpochNumber(rows: JsonObject[]): Array<{ epochNumber: number | null; items: JsonObject[] }> {
  const groups = new Map<number | null, JsonObject[]>();
  for (const row of rows) {
    const epochNumber = numberValue(row.epochNumber);
    const key = epochNumber ?? null;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return Array.from(groups, ([epochNumber, items]) => ({ epochNumber, items })).sort((left, right) => {
    if (left.epochNumber === null) return 1;
    if (right.epochNumber === null) return -1;
    return right.epochNumber - left.epochNumber;
  });
}

/** Same precedence order `RewardAmount`/`rewardPresentation` use in `/rewards`: base/allocated before a provisional estimate. */
export function computeRowTotals(rows: JsonObject[]): { countedPosts: number; paidLamports: number; reserveLamports: number } {
  let paidLamports = 0;
  let reserveLamports = 0;
  for (const row of rows) {
    const paid = numberValue(row.paidLamports);
    const stage = textValue(row.stage);
    if (stage === "paid" || paid !== null) {
      paidLamports += paid ?? numberValue(row.baseRewardLamports ?? row.allocatedLamports) ?? 0;
      continue;
    }
    const allocated = numberValue(row.baseRewardLamports ?? row.allocatedLamports);
    const provisional = numberValue(row.preliminaryBaseRewardLamports ?? row.provisionalRewardLamports);
    reserveLamports += allocated ?? provisional ?? 0;
  }
  return { countedPosts: rows.length, paidLamports, reserveLamports };
}

export function formatSolFromLamports(lamports: number): string {
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(lamports / 1_000_000_000)} SOL`;
}
