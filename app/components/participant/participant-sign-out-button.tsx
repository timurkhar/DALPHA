"use client";

import { useState } from "react";

import { ActionBar } from "@/components/product-ui/product-ui";
import { signOutParticipant, type ParticipantReturnPage } from "@/lib/participant-auth-client";

import { ParticipantActionButton } from "./participant-action-button";

/** The account action of a signed-in participant identity row; reloads `returnTo` (default `/me`). */
export function ParticipantSignOutButton({ returnTo }: { returnTo?: ParticipantReturnPage } = {}) {
  const [signingOut, setSigningOut] = useState(false);
  return (
    <ActionBar ariaLabel="Account">
      <ParticipantActionButton
        disabled={signingOut}
        onClick={() => {
          setSigningOut(true);
          void signOutParticipant(returnTo);
        }}
        tone="neutral"
      >
        Sign out
      </ParticipantActionButton>
    </ActionBar>
  );
}
