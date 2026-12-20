"use client";

import { useCallback, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

import { ParticipantPageV2, type ParticipantPageV2State } from "@/components/participant/participant-page-v2";
import type { SignInNotice } from "@/components/participant/sign-in-notices";
import { objectValue, textValue } from "@/lib/contracts";

import { savePayoutAddress, submitPostClaim } from "./actions";

/**
 * The participant view refreshes every 15 s while visible. When the running
 * epoch elapses, its successor is looked for every 5 s while
 * the tab is visible, for at most 24 attempts (about two minutes of visible
 * time). A hidden tab makes no requests and picks the search up again when it
 * becomes visible; if the program paused or ended, the search gives up.
 */
const EPOCH_RETRY_MS = 5_000;
const EPOCH_RETRY_MAX_ATTEMPTS = 24;
const PARTICIPANT_REFRESH_MS = 15_000;

export function ParticipantPageClient({ state, notice }: { state: ParticipantPageV2State; notice: SignInNotice | null }) {
  const router = useRouter();
  const canRefresh = state.kind === "participant" || (state.kind === "unavailable" && state.identity !== null);
  const [refreshPending, startRefresh] = useTransition();
  const inFlight = useRef(false);
  const nextRefreshAt = useRef(Date.now() + PARTICIPANT_REFRESH_MS);
  const timer = useRef<number | null>(null);
  /** An elapsed epoch is waiting for its successor. */
  const waiting = useRef(false);
  const attempts = useRef(0);
  const endedAt = useRef<string | null>(null);

  useEffect(() => { inFlight.current = refreshPending; }, [refreshPending]);

  const stopTimer = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
  }, []);

  const stopWaiting = useCallback(() => {
    waiting.current = false;
    attempts.current = 0;
    endedAt.current = null;
  }, []);

  useEffect(() => {
    if (state.kind !== "participant") {
      stopWaiting();
      return;
    }
    const nextEndsAt = textValue(objectValue(state.view.rewards.currentEpochSummary).ends_at);
    if (waiting.current && nextEndsAt && nextEndsAt !== endedAt.current) stopWaiting();
  }, [state, stopWaiting]);

  const refreshParticipant = useCallback(() => {
    if (!canRefresh || inFlight.current || document.visibilityState !== "visible") return false;
    inFlight.current = true;
    nextRefreshAt.current = Date.now() + PARTICIPANT_REFRESH_MS;
    startRefresh(() => router.refresh());
    return true;
  }, [canRefresh, router, startRefresh]);

  const attempt = useCallback(() => {
    if (document.visibilityState !== "visible") {
      stopTimer();
      return;
    }
    if (waiting.current && attempts.current >= EPOCH_RETRY_MAX_ATTEMPTS) {
      stopWaiting();
      return;
    }
    if (!waiting.current && Date.now() < nextRefreshAt.current) return;
    if (refreshParticipant() && waiting.current) attempts.current += 1;
  }, [refreshParticipant, stopTimer, stopWaiting]);

  const startTimer = useCallback(() => {
    if (timer.current === null) timer.current = window.setInterval(attempt, EPOCH_RETRY_MS);
  }, [attempt]);

  useEffect(() => {
    if (!canRefresh) return;
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        nextRefreshAt.current = 0;
        attempt();
        startTimer();
      } else {
        stopTimer();
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (document.visibilityState === "visible") startTimer();
    return () => {
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [attempt, canRefresh, startTimer, stopTimer]);

  useEffect(() => stopWaiting, [stopWaiting]);

  const onEpochElapsed = useCallback(() => {
    if (state.kind !== "participant" || waiting.current) return;
    waiting.current = true;
    attempts.current = 0;
    endedAt.current = textValue(objectValue(state.view.rewards.currentEpochSummary).ends_at);
    if (document.visibilityState === "visible") {
      attempt();
      startTimer();
    }
  }, [attempt, state, startTimer]);

  return <ParticipantPageV2
    actions={{ savePayoutAddress, submitPostClaim, onClaimSettled: refreshParticipant }}
    notice={notice}
    onEpochElapsed={onEpochElapsed}
    state={state}
  />;
}
