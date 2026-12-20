import { NextResponse } from "next/server";

import {
  isTokenBoardPublicApiEnabled,
  publicSurfaceDisabledResponse,
} from "@/lib/public-surface-gate";
import {
  acquirePublicSseCapacity,
  publicSseCapacityExceededResponse,
} from "@/lib/sse-capacity";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isTokenBoardPublicApiEnabled()) return publicSurfaceDisabledResponse("token-board-stream");
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  if (!baseUrl || !token) return unavailable();
  const capacity = acquirePublicSseCapacity();
  if (!capacity) return publicSseCapacityExceededResponse();
  try {
    const response = await fetch(`${baseUrl}/api/public/v1/token-board/stream`, {
      method: "GET",
      headers: {
        Accept: "text/event-stream",
        "x-public-service-token": token,
      },
      cache: "no-store",
      signal: request.signal,
    });
    if (!response.ok || !response.body) {
      capacity.release();
      return unavailable();
    }
    return new Response(capacity.wrap(response.body, request.signal), {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-store, no-transform",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    capacity.release();
    return unavailable();
  }
}

function unavailable() {
  return NextResponse.json(
    { detail: "realtime token board stream unavailable" },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "1",
      },
    },
  );
}
