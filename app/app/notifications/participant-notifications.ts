import "server-only";

import { headers } from "next/headers";

import { participantGatewayRequest } from "@/lib/participant-api";
import { readParticipantSession } from "@/lib/participant-auth";
import { parseParticipantNotifications, type ParticipantNotification } from "@/lib/participant-contract";

/** The signed-in participant's notifications, or null when they cannot be read right now. */
export async function loadParticipantNotifications(): Promise<ParticipantNotification[] | null> {
  const session = await readParticipantSession(await headers());
  if (!session) return null;
  const result = await participantGatewayRequest({
    path: "/api/public/v1/participant/notifications",
    sessionToken: session.session.token,
  });
  return result.ok ? parseParticipantNotifications(result.data) : null;
}
