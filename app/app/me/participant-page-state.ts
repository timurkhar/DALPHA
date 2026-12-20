import "server-only";

import { headers } from "next/headers";

import { participantGatewayRequest, readParticipantAdmissionMode } from "@/lib/participant-api";
import { getParticipantAuth, readParticipantSession, type ParticipantSession } from "@/lib/participant-auth";
import { parseParticipantView, type ParticipantView } from "@/lib/participant-contract";

/** Who is signed in, from the Better Auth session, for states without a participant view. */
export type SessionIdentity = { avatarUrl: string | null; displayName: string; handle: string };

export type ParticipantPageState =
  | { kind: "participant"; view: ParticipantView }
  | { kind: "signed-out"; sessionEnded: boolean }
  | { kind: "closed"; identity: SessionIdentity | null }
  | { kind: "not-admitted"; identity: SessionIdentity | null }
  | { kind: "unavailable"; identity: SessionIdentity | null };

const X_HANDLE = /^[A-Za-z0-9_]{1,15}$/;

/** Handle used only as this participant's private display-route slug. */
export function normalizeParticipantHandle(value: string | null | undefined): string | null {
  const handle = (value ?? "").replace(/^@/, "").trim();
  return X_HANDLE.test(handle) ? handle.toLowerCase() : null;
}

export function participantRouteHandle(state: ParticipantPageState): string | null {
  if (state.kind === "participant") return normalizeParticipantHandle(state.view.identity.handle);
  return null;
}

/**
 * Resolves what `/me` shows. With a session, the read API decides (it checks
 * the session row, the mode and admission on every request); without one,
 * only the global mode is read, fresh, so the sign-in view never outlives a
 * switch to `off`.
 */
export async function loadParticipantPageState(): Promise<ParticipantPageState> {
  const session = await readParticipantSession(await headers());
  if (session) {
    const identity = sessionIdentity(session);
    const result = await participantGatewayRequest({
      path: "/api/public/v1/participant/me",
      sessionToken: session.session.token,
    });
    if (result.ok) {
      const view = parseParticipantView(result.data);
      return view ? { kind: "participant", view } : { identity, kind: "unavailable" };
    }
    switch (result.code) {
      case "participant_session_invalid":
        return { kind: "signed-out", sessionEnded: true };
      case "participant_access_closed":
        return { identity, kind: "closed" };
      case "participant_not_admitted":
        return { identity, kind: "not-admitted" };
      default:
        return { identity, kind: "unavailable" };
    }
  }

  const mode = await readParticipantAdmissionMode({ maxAgeMs: 0 });
  if (mode === "off") return { identity: null, kind: "closed" };
  if (mode === null || !getParticipantAuth()) return { identity: null, kind: "unavailable" };
  return { kind: "signed-out", sessionEnded: false };
}

function sessionIdentity(session: ParticipantSession): SessionIdentity | null {
  const handle = normalizeParticipantHandle(session.user.xUsername);
  if (!handle) return null;
  return {
    avatarUrl: session.user.image ?? null,
    displayName: session.user.name || `@${handle}`,
    handle,
  };
}
