"use client";

import { ParticipantPageV2, type ParticipantPageV2State } from "@/components/participant/participant-page-v2";
import type { SignInNotice } from "@/components/participant/sign-in-notices";
import { signInWithX, signOutParticipant } from "@/lib/participant-auth-client";

/**
 * The compact participant card for a visitor who has no notifications list:
 * signed out, sign-in closed, account not admitted, or the read unavailable.
 * Sign-in and sign-out return here, and the Rewards link stays off this page.
 */
export function NotificationEntryCard({
  notice,
  state,
}: {
  notice: SignInNotice | null;
  state: Exclude<ParticipantPageV2State, { kind: "participant" }>;
}) {
  return (
    <ParticipantPageV2
      actions={{
        signIn: () => signInWithX("/notifications"),
        signOut: () => void signOutParticipant("/notifications"),
      }}
      notice={notice}
      showRewardsLink={false}
      state={state}
    />
  );
}
