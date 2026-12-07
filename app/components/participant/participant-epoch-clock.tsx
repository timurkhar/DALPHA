"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { formatRewardCountdown, resolveRewardEpochClock } from "@/app/rewards/reward-epoch-clock";
import { numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";

import styles from "./participant-page-v2.module.css";

/**
 * The `/rewards` review clock for one page: the same snapshot fields
 * (`currentEpochSummary` plus `programState`), the same resolver and the
 * same 250ms tick, so the countdown here and on `/rewards` always agree.
 */
export function useParticipantEpochClock(program: JsonObject | null) {
  const epoch = objectValue(program?.currentEpochSummary);
  const programState = textValue(program?.programState);
  const freshness = textValue(epoch.freshness);
  const status = textValue(epoch.status);
  const startsAt = textValue(epoch.starts_at);
  const endsAt = textValue(epoch.ends_at);
  const observedAt = textValue(epoch.observed_at);
  const windowSeconds = numberValue(epoch.window_seconds);
  const snapshotRemaining = numberValue(epoch.seconds_remaining);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    setElapsedSeconds(0);
    if (status !== "active" || freshness !== "fresh" || programState !== "active_shadow") return;
    const anchor = Date.now();
    const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - anchor) / 1_000)), 250);
    return () => window.clearInterval(timer);
  }, [endsAt, freshness, observedAt, programState, snapshotRemaining, status]);

  const clock = resolveRewardEpochClock({
    endsAt,
    freshness,
    observedAt,
    programState,
    secondsRemaining: snapshotRemaining,
    startsAt,
    status,
    windowSeconds,
  }, elapsedSeconds);
  return {
    activeWindow: clock.state === "active" || clock.state === "elapsed",
    clock,
    endsAt,
    epochNumber: numberValue(epoch.epoch_number),
    windowSeconds,
  };
}

/**
 * The running review epoch: its number, the time until it closes and how far
 * it has run. `onElapsed` fires once per epoch when the countdown reaches
 * zero, so a caller holding a live projection can fetch the next window.
 */
export function ParticipantEpochBlock({
  className = "",
  onElapsed,
  personalCount = null,
  program,
}: {
  className?: string;
  onElapsed?: () => void;
  /** The participant's own items in the running epoch; omitted for a signed-out visitor. */
  personalCount?: number | null;
  program: JsonObject | null;
}) {
  const { activeWindow, clock, endsAt, epochNumber, windowSeconds } = useParticipantEpochClock(program);
  const reportedEpoch = useRef<string | null>(null);

  useEffect(() => {
    if (clock.state !== "elapsed" || !onElapsed || reportedEpoch.current === endsAt) return;
    reportedEpoch.current = endsAt;
    onElapsed();
  }, [clock.state, endsAt, onElapsed]);

  const heading = activeWindow && epochNumber !== null ? `Epoch ${new Intl.NumberFormat("en-US").format(epochNumber)}` : "Review epoch";

  return (
    <section aria-label="Current review epoch" className={`${styles.cell} ${styles.epoch} ${className}`.trim()} data-state={clock.state}>
      <div className={styles.epochInner}>
        <div className={styles.epochMain}>
          <header className={styles.epochHead}>
            <span className={styles.clockEyebrow}>{heading.toUpperCase()}</span>
            {activeWindow && windowSeconds ? <small>{reviewWindow(windowSeconds)}</small> : null}
          </header>
          <strong className={styles.countdown} data-countdown-state={clock.state}>
            <span>{formatRewardCountdown(clock.remainingSeconds)}</span>
            <small>{clock.label}</small>
          </strong>
        </div>
        <div className={styles.epochProgress}>
          <div
            aria-label="Epoch progress"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={clock.elapsedPercent}
            className={styles.epochBar}
            role="progressbar"
          >
            <span style={{ width: `${clock.elapsedPercent}%` }} />
          </div>
          <footer className={styles.epochFoot}>
            {personalCount !== null && activeWindow ? (
              <span>Your posts this epoch: <strong>{new Intl.NumberFormat("en-US").format(personalCount)}</strong></span>
            ) : <span>Posts are reviewed per epoch.</span>}
            <Link className={styles.control} href="/rewards">Leaderboard</Link>
          </footer>
        </div>
      </div>
    </section>
  );
}

function reviewWindow(seconds: number): string {
  return seconds % 60 === 0 ? `${seconds / 60} minute review window` : `${seconds} second review window`;
}
