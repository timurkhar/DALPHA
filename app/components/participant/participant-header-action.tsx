"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { EntityAvatar } from "@/components/entity-avatar";
import { ProviderMark } from "@/components/product-ui/product-ui";
import { signInWithX } from "@/lib/participant-auth-client";
import { parseAdmissionMode, type ParticipantHeaderState } from "@/lib/participant-contract";

import styles from "./participant-header-action.module.css";

/**
 * Far-right topbar control: "Sign in" with the X mark while signed out, the
 * participant's avatar and @handle (linking to /me) while signed in, and
 * nothing when sign-in is off or its state is unknown.
 */
export function ParticipantHeaderAction() {
  const [state, setState] = useState<ParticipantHeaderState | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/participant/header", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() as Promise<unknown> : null))
      .then((payload) => setState(parseHeaderState(payload)))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!state || state.mode === "off") return null;

  if (state.participant) {
    const handle = state.participant.handle;
    return (
      <Link
        aria-label={handle ? `Your rewards, @${handle}` : "Your rewards"}
        className={`${styles.action} ${styles.identity}`}
        href={handle ? `/me/${encodeURIComponent(handle)}` : "/me"}
        title={handle ? `@${handle}` : "Your rewards"}
      >
        <EntityAvatar
          className={styles.avatar}
          imageUrl={state.participant.avatarUrl}
          label={(handle ?? "W").slice(0, 1).toUpperCase()}
          loading="eager"
          seed={`participant:${handle ?? "me"}`}
          shape="circle"
        />
        {handle ? <span className={styles.label}>@{handle}</span> : null}
      </Link>
    );
  }

  return (
    <button
      aria-label="Sign in with X"
      className={styles.action}
      disabled={starting}
      onClick={async () => {
        setStarting(true);
        // On success the browser leaves for x.com; only a failure returns here.
        if (!(await signInWithX())) setStarting(false);
      }}
      title="Sign in with X"
      type="button"
    >
      <ProviderMark provider="x" />
      <span className={styles.label}>Sign in</span>
    </button>
  );
}

function parseHeaderState(payload: unknown): ParticipantHeaderState | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as { mode?: unknown; participant?: unknown };
  const mode = parseAdmissionMode(record.mode);
  if (!mode) return null;
  const participant = record.participant && typeof record.participant === "object"
    ? record.participant as { avatarUrl?: unknown; handle?: unknown }
    : null;
  return {
    mode,
    participant: participant
      ? {
          avatarUrl: typeof participant.avatarUrl === "string" ? participant.avatarUrl : null,
          handle: typeof participant.handle === "string" && participant.handle ? participant.handle : null,
        }
      : null,
  };
}
