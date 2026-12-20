import type { Metadata } from "next";

import type { ParticipantPageV2State } from "@/components/participant/participant-page-v2";
import { ParticipantIdentityHeader } from "@/components/participant/participant-identity-header";
import { ParticipantSignOutButton } from "@/components/participant/participant-sign-out-button";
import { signInNotice } from "@/components/participant/sign-in-notices";
import { StateMessage } from "@/components/product-ui/product-ui";
import type { ParticipantNotification } from "@/lib/participant-contract";

import { loadParticipantPageState, type ParticipantPageState, type SessionIdentity } from "../me/participant-page-state";
import { BrowserNotificationControl } from "./browser-notification-control";
import { NotificationEntryCard } from "./notification-entry-card";
import { loadParticipantNotifications } from "./participant-notifications";
import { PersonalNotificationList } from "./personal-notification-list";
import styles from "./notifications.module.css";

// Personal and session-bound: rendered on every request, never cached.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Notifications",
  robots: { follow: false, index: false },
};

type EntryState = Exclude<ParticipantPageState, { kind: "participant" }>;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const errorParam = (await searchParams).error;
  const errorCode = Array.isArray(errorParam) ? errorParam[0] : errorParam;
  const state = await loadParticipantPageState();
  const notice = state.kind !== "participant" ? signInNotice(errorCode) : null;
  const items = state.kind === "participant" ? await loadParticipantNotifications() : null;

  // One field, separate panels: the /rewards composition (page, field, panel).
  return (
    <div className={`page-content notifications-page ${styles.page}`}>
      <section aria-label="DALPHA Notifications" className={styles.field}>
        <header className={`${styles.panel} ${styles.title}`}>
          <h1>Notifications</h1>
          <p>Updates about your own posts, rewards and payouts. Market events are in Feed.</p>
        </header>

        {state.kind === "participant" ? (
          <>
            <BrowserNotificationControl />
            <UpdatesPanel identity={state.view.identity} items={items} />
          </>
        ) : (
          <section
            aria-label={state.kind === "signed-out" ? "Sign in" : "Notifications access"}
            className={`${styles.panel} ${styles.entryCard}`}
          >
            <NotificationEntryCard notice={notice} state={entryState(state)} />
          </section>
        )}
      </section>
    </div>
  );
}

/** The v2 card takes the closed and not-admitted states with the public program payload, which this page has no use for. */
function entryState(state: EntryState): Exclude<ParticipantPageV2State, { kind: "participant" }> {
  return state.kind === "closed" || state.kind === "not-admitted" ? { ...state, program: null } : state;
}

/** The activity panel: who is signed in (with sign-out) beside the list, its empty state or its error. */
function UpdatesPanel({
  identity,
  items,
}: {
  identity: Pick<SessionIdentity, "displayName" | "handle"> & { avatarUrl: string | null };
  items: ParticipantNotification[] | null;
}) {
  const empty = items !== null && items.length === 0;
  return (
    <section aria-label="Your notifications" className={`${styles.panel} ${styles.updates}`} data-participant-state="participant">
      <header>
        <div>
          <span className={styles.updatesLabel}>YOUR UPDATES</span>
          <h2>{empty ? "Nothing yet" : "Recent activity"}</h2>
        </div>
        <ParticipantIdentityHeader
          actions={<ParticipantSignOutButton returnTo="/notifications" />}
          displayName={identity.displayName}
          handle={identity.handle}
          imageUrl={identity.avatarUrl}
        />
      </header>
      {items === null ? (
        <div className={styles.updatesBody}>
          <StateMessage body="Try again in a few minutes." title="Notifications can't be loaded right now" tone="warning" />
        </div>
      ) : empty ? (
        <div className={styles.updatesBody}>
          <p>Updates will appear here when one of your posts is reviewed or counted, a payout is sent or fails, or your payout address changes.</p>
        </div>
      ) : (
        <PersonalNotificationList items={items} />
      )}
    </section>
  );
}
