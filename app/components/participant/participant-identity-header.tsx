import type { ReactNode } from "react";

import { ActionBar, EntityIdentity } from "@/components/product-ui/product-ui";

import { ParticipantActionButton } from "./participant-action-button";
import styles from "./participant-profile.module.css";

/**
 * Shared identity row for a participant: avatar, display name, @handle and an
 * optional account action. `/me` passes its sign-out control as `actions`;
 * the fixture lab passes `onSignOut`; the lab's real-data page passes neither.
 */
export function ParticipantIdentityHeader({
  actions,
  displayName,
  handle,
  imageUrl,
  onSignOut,
}: {
  actions?: ReactNode;
  displayName: string;
  handle: string;
  imageUrl?: string | null;
  onSignOut?: () => void;
}) {
  return (
    <header className={styles.identityHeader}>
      <EntityIdentity
        imageUrl={imageUrl}
        kind="account"
        label={handle}
        meta={displayName}
        title={`@${handle}`}
      />
      {actions ?? (onSignOut ? (
        <ActionBar ariaLabel="Account">
          <ParticipantActionButton onClick={onSignOut} tone="neutral">Sign out</ParticipantActionButton>
        </ActionBar>
      ) : null)}
    </header>
  );
}
