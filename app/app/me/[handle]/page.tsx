import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ParticipantPageContent } from "../page";
import { loadParticipantPageState, normalizeParticipantHandle, participantRouteHandle } from "../participant-page-state";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your rewards", robots: { follow: false, index: false } };

/**
 * A private display alias for the signed-in participant. The path is never a
 * lookup key: the session-backed participant read resolves the identity first.
 */
export default async function ParticipantHandlePage({ params }: { params: Promise<{ handle: string }> }) {
  let requested: string | null = null;
  try {
    requested = normalizeParticipantHandle(decodeURIComponent((await params).handle));
  } catch {
    notFound();
  }
  const state = await loadParticipantPageState();
  if (state.kind !== "participant") return <ParticipantPageContent notice={null} state={state} />;
  const authenticated = participantRouteHandle(state);
  if (!requested || !authenticated || requested !== authenticated) notFound();
  return <ParticipantPageContent notice={null} state={state} />;
}
