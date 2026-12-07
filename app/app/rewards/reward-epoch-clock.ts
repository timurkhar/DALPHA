export type RewardEpochClockState = "active" | "elapsed" | "paused" | "stale" | "skew" | "unavailable";

export type RewardEpochClockInput = {
  endsAt?: string | null;
  freshness?: string | null;
  observedAt?: string | null;
  programState?: string | null;
  secondsRemaining?: number | null;
  startsAt?: string | null;
  status?: string | null;
  windowSeconds?: number | null;
};

export type RewardEpochClockView = {
  elapsedPercent: number;
  label: string;
  remainingSeconds: number | null;
  state: RewardEpochClockState;
};

const CLOCK_TOLERANCE_SECONDS = 2;
const CURRENT_REWARD_STAGES = new Set(["observed", "evidence_building", "metrics_wait", "security_review"]);
// A post the Treasury queue is holding for the next epoch close ("security_review")
// has no epoch number yet - only a closed epoch gets one - but it cannot be an
// earlier or unassigned cycle either: it enters that stage only once scored, and
// that happens only inside the epoch that is open right now.
const TREASURY_PENDING_STAGE = "security_review";

export function resolveRewardEpochClock(
  input: RewardEpochClockInput,
  elapsedSinceMountSeconds = 0,
): RewardEpochClockView {
  if (!input.programState) return unavailable("Clock unavailable");
  if (input.programState !== "active_shadow" || input.status !== "active") {
    return unavailable("Clock paused", "paused");
  }
  if (input.freshness !== "fresh") return unavailable("Observation is stale", "stale");

  const startsAt = timestamp(input.startsAt);
  const endsAt = timestamp(input.endsAt);
  const observedAt = timestamp(input.observedAt);
  const windowSeconds = finiteWhole(input.windowSeconds);
  const snapshotRemaining = finiteWhole(input.secondsRemaining);
  if (
    startsAt === null
    || endsAt === null
    || observedAt === null
    || windowSeconds === null
    || windowSeconds <= 0
    || snapshotRemaining === null
    || snapshotRemaining < 0
    || startsAt >= endsAt
  ) return unavailable("Clock unavailable");

  const impliedRemaining = Math.max(0, Math.floor((endsAt - observedAt) / 1_000));
  if (Math.abs(impliedRemaining - snapshotRemaining) > CLOCK_TOLERANCE_SECONDS) {
    return unavailable("Clock needs refresh", "skew");
  }

  const elapsed = Math.max(0, finiteWhole(elapsedSinceMountSeconds) ?? 0);
  const remainingSeconds = Math.max(0, snapshotRemaining - elapsed);
  const elapsedPercent = Math.max(0, Math.min(100, Math.round(((windowSeconds - remainingSeconds) / windowSeconds) * 100)));
  if (remainingSeconds === 0) {
    return { elapsedPercent: 100, label: "Review window closed", remainingSeconds: 0, state: "elapsed" };
  }
  return { elapsedPercent, label: "Live countdown", remainingSeconds, state: "active" };
}

export function formatRewardCountdown(value: number | null): string {
  if (value === null) return "—";
  const seconds = Math.max(0, Math.floor(value));
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? [hours, minutes, remainder].map((part) => String(part).padStart(2, "0")).join(":")
    : [minutes, remainder].map((part) => String(part).padStart(2, "0")).join(":");
}

export function groupRowsByCanonicalEpoch<T extends { epochId?: unknown }>(rows: T[]) {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const epochId = typeof row.epochId === "string" && row.epochId.trim() ? row.epochId.trim() : "";
    const key = epochId || null;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups, ([epochId, items]) => ({ epochId, items }));
}

export function currentRewardActivityRows<T extends { itemId?: unknown; signal?: unknown; stage?: unknown }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return currentRewardRows(rows).filter((row, index) => {
    if (!row.signal || typeof row.signal !== "object" || Array.isArray(row.signal)) return false;
    const signal = row.signal as Record<string, unknown>;
    if (!Object.keys(signal).length) return false;
    const signalId = typeof signal.signalId === "string" ? signal.signalId.trim() : "";
    const itemId = typeof row.itemId === "string" ? row.itemId.trim() : "";
    const key = signalId || itemId || `reward-activity-${index}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function currentRewardRows<T extends { stage?: unknown }>(rows: T[]): T[] {
  return rows.filter((row) => typeof row.stage === "string" && CURRENT_REWARD_STAGES.has(row.stage));
}

/**
 * Whether a row belongs to the epoch that is open right now: either it carries
 * that exact epoch number, or it is a scored-but-unclosed Treasury-pending post
 * that has no number yet because only a closed epoch gets one.
 */
export function isCurrentEpochRow<T extends { epochId?: unknown; epochNumber?: unknown; stage?: unknown }>(
  row: T, currentEpochNumber: number | null,
): boolean {
  if (currentEpochNumber !== null && row.epochNumber === currentEpochNumber) return true;
  return (
    !row.epochId
    && (row.epochNumber === null || row.epochNumber === undefined)
    && row.stage === TREASURY_PENDING_STAGE
  );
}

export function outstandingRewardRows<T extends { epochId?: unknown; epochNumber?: unknown; stage?: unknown }>(
  rows: T[], currentEpochNumber: number | null,
): T[] {
  if (currentEpochNumber === null) return [];
  return currentRewardRows(rows).filter((row) => !row.epochId && !isCurrentEpochRow(row, currentEpochNumber));
}

export function completedRewardRows<T extends { epochId?: unknown; stage?: unknown }>(rows: T[]): T[] {
  return rows.filter((row) => (
    typeof row.epochId === "string"
    && Boolean(row.epochId.trim())
    && (typeof row.stage !== "string" || !CURRENT_REWARD_STAGES.has(row.stage))
  ));
}

export function rewardHistoryRows<T extends { candidateId?: unknown; epochId?: unknown; stage?: unknown }>(
  queue: T[], transactions: T[],
): T[] {
  const payments = completedRewardRows(transactions);
  const paidPosts = new Set(payments.flatMap((row) => (
    typeof row.candidateId === "string" && row.candidateId
      ? [JSON.stringify([row.epochId, row.candidateId])]
      : []
  )));
  const unpaid = completedRewardRows(queue).filter((row) => (
    !paidPosts.has(JSON.stringify([row.epochId, row.candidateId]))
  ));
  return [...payments, ...unpaid];
}

function timestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function finiteWhole(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : null;
}

function unavailable(label: string, state: RewardEpochClockState = "unavailable"): RewardEpochClockView {
  return { elapsedPercent: 0, label, remainingSeconds: null, state };
}
