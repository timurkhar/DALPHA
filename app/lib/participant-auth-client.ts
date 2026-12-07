import { createAuthClient } from "better-auth/client";

/**
 * Browser helpers for participant sign-in. Only call them from event handlers
 * or effects: the client is created on first use from the page origin.
 */

const PARTICIPANT_AUTH_BASE_PATH = "/api/participant-auth";
const PARTICIPANT_PAGE = "/me";
const PENDING_ADDRESS_KEY = "dalpha:participant-pending-address";

/** Pages a sign-in or sign-out may return to; anything else falls back to `/me`. */
export type ParticipantReturnPage = "/me" | "/notifications";
const RETURN_PAGES: ReadonlySet<string> = new Set<ParticipantReturnPage>(["/me", "/notifications"]);

function returnPage(value: string | undefined): ParticipantReturnPage {
  return value && RETURN_PAGES.has(value) ? value as ParticipantReturnPage : PARTICIPANT_PAGE;
}

let client: ReturnType<typeof createAuthClient> | null = null;

function participantAuthClient() {
  client ??= createAuthClient({ baseURL: window.location.origin, basePath: PARTICIPANT_AUTH_BASE_PATH });
  return client;
}

/**
 * Starts the X sign-in. On success the browser leaves for x.com and comes
 * back to `returnTo` (default `/me`); a refusal comes back as
 * `<returnTo>?error=<code>`. Resolves to false when the sign-in could not start.
 */
export async function signInWithX(returnTo?: ParticipantReturnPage): Promise<boolean> {
  const page = returnPage(returnTo);
  try {
    const { error } = await participantAuthClient().signIn.social({
      callbackURL: page,
      errorCallbackURL: page,
      newUserCallbackURL: page,
      provider: "twitter",
    });
    return !error;
  } catch {
    return false;
  }
}

/** Ends the participant session and reloads `returnTo` (default `/me`), which also refreshes the site header. */
export async function signOutParticipant(returnTo?: ParticipantReturnPage): Promise<void> {
  try {
    await participantAuthClient().signOut();
  } catch {
    // The reload below shows whatever state the server still holds.
  }
  window.location.assign(returnPage(returnTo));
}

/** Keeps a typed payout address across the round trip to x.com (this tab only). */
export function rememberPendingPayoutAddress(value: string): void {
  try {
    window.sessionStorage.setItem(PENDING_ADDRESS_KEY, value);
  } catch {
    // Storage can be unavailable (private mode); the participant retypes.
  }
}

export function takePendingPayoutAddress(): string | null {
  try {
    const value = window.sessionStorage.getItem(PENDING_ADDRESS_KEY);
    if (value !== null) window.sessionStorage.removeItem(PENDING_ADDRESS_KEY);
    return value;
  } catch {
    return null;
  }
}
