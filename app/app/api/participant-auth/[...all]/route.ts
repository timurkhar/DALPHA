import { toNextJsHandler } from "better-auth/next-js";

import { getParticipantAuth } from "@/lib/participant-auth";

// Participant sign-in (Better Auth). `/api/auth/*` stays with the preview gate.
export const dynamic = "force-dynamic";

const PRIVATE_NO_STORE = "private, no-store, max-age=0";

function participantAuthRoute(method: "GET" | "POST") {
  return async function handle(request: Request): Promise<Response> {
    const auth = getParticipantAuth();
    if (!auth) {
      return new Response("Participant sign-in is not configured", {
        headers: { "Cache-Control": PRIVATE_NO_STORE },
        status: 503,
      });
    }
    const response = await toNextJsHandler(auth)[method](request);
    // Session and OAuth answers must never reach a shared cache.
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", PRIVATE_NO_STORE);
    return new Response(response.body, { headers, status: response.status, statusText: response.statusText });
  };
}

export const GET = participantAuthRoute("GET");
export const POST = participantAuthRoute("POST");
