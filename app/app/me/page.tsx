import type { Metadata } from "next";
import { redirect } from "next/navigation";

import type { ParticipantPageV2State } from "@/components/participant/participant-page-v2";
import { signInNotice, type SignInNotice } from "@/components/participant/sign-in-notices";

import { ParticipantPageClient } from "./participant-page-client";
import { loadParticipantPageState, participantRouteHandle, type ParticipantPageState } from "./participant-page-state";

// Per-participant and session-bound: rendered on every request, never cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your rewards",
  robots: { follow: false, index: false },
};

type Notice = SignInNotice;

export default async function ParticipantPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const errorParam = (await searchParams).error;
  const errorCode = Array.isArray(errorParam) ? errorParam[0] : errorParam;
  const state = await loadParticipantPageState();
  const canonicalHandle = participantRouteHandle(state);
  if (canonicalHandle) redirect(`/me/${encodeURIComponent(canonicalHandle)}`);
  const notice = state.kind !== "participant" ? signInNotice(errorCode) : null;

  return <ParticipantPageContent notice={notice} state={state} />;
}

export function ParticipantPageContent({ notice, state }: { notice: Notice | null; state: ParticipantPageState }) {
  const v2State: ParticipantPageV2State = state.kind === "closed" || state.kind === "not-admitted"
    ? { ...state, program: null }
    : state;
  return <ParticipantPageClient notice={notice} state={v2State} />;
}
