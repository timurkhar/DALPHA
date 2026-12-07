"use client";

import Link from "next/link";
import { useState } from "react";

import { ProviderMark } from "@/components/product-ui/product-ui";
import { signInWithX, type ParticipantReturnPage } from "@/lib/participant-auth-client";

import styles from "./participant-profile.module.css";

const DEFAULT_MESSAGE = "Sign in to view your rewards.";

/**
 * The signed-out participant view: one sentence, "Sign in", what X will ask
 * for, and the Terms and Privacy Policy the sign-in accepts. Without
 * `onSignIn` it starts the real X sign-in; the design lab passes a fixture
 * handler instead.
 */
export function ParticipantSignInPrompt({
  message = DEFAULT_MESSAGE,
  onSignIn,
  returnTo,
}: {
  message?: string;
  onSignIn?: () => void;
  /** Page the X sign-in comes back to; `/me` when omitted. */
  returnTo?: ParticipantReturnPage;
}) {
  const [state, setState] = useState<"idle" | "starting" | "failed">("idle");

  async function handleSignIn() {
    if (onSignIn) {
      onSignIn();
      return;
    }
    setState("starting");
    // On success the browser leaves for x.com, so only a failure comes back here.
    if (!(await signInWithX(returnTo))) setState("failed");
  }

  return (
    <div className={styles.signInPrompt}>
      <p className={styles.plainCopy}>{message}</p>
      <button className={styles.primaryAction} disabled={state === "starting"} onClick={handleSignIn} type="button">
        <ProviderMark provider="x" />
        <span>Sign in</span>
      </button>
      {state === "failed" ? (
        <p className={styles.addressNote} role="status">Sign-in didn&apos;t start. Try again in a moment.</p>
      ) : null}
      <div className={styles.signInNotes}>
        <p className={styles.plainCopy}>
          X will ask for read-only access. We only use it to confirm the account is yours.
        </p>
        <p className={styles.legalNote}>
          By signing in you agree to the <Link href="/terms">Terms</Link> and{" "}
          <Link href="/privacy">Privacy Policy</Link>
        </p>
      </div>
    </div>
  );
}
