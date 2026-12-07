import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { readParticipantAdmissionMode } from "@/lib/participant-api";
import { getParticipantAuth, readParticipantSession } from "@/lib/participant-auth";
import type { ParticipantHeaderState } from "@/lib/participant-contract";

/**
 * Sign-in state for the site header. It is fetched by the browser rather than
 * rendered into the page, because public HTML is cached at the edge and must
 * never carry one participant's identity. The mode comes from a short-lived
 * per-process copy; the session is read only when sign-in is open, and with
 * Better Auth's cookie cache that needs no database round trip.
 */
export const dynamic = "force-dynamic";

const CLOSED: ParticipantHeaderState = { mode: "off", participant: null };

export async function GET() {
  const mode = await readParticipantAdmissionMode();
  let state = CLOSED;
  if (mode && mode !== "off" && getParticipantAuth()) {
    const session = await readParticipantSession(await headers());
    state = {
      mode,
      participant: session
        ? { avatarUrl: session.user.image ?? null, handle: session.user.xUsername ?? null }
        : null,
    };
  }
  return NextResponse.json(state, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
}
