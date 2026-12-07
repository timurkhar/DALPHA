import { NextResponse } from "next/server";

import {
  isTokenChartPublicApiEnabled,
  publicSurfaceDisabledResponse,
} from "@/lib/public-surface-gate";
import {
  acquirePublicSseCapacity,
  publicSseCapacityExceededResponse,
} from "@/lib/sse-capacity";

export const dynamic = "force-dynamic";

const MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  if (!isTokenChartPublicApiEnabled()) return publicSurfaceDisabledResponse("token-chart-stream");
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  const requestUrl = new URL(request.url);
  const mint = (requestUrl.searchParams.get("mint") ?? "").trim();
  const parsedAfter = Number(requestUrl.searchParams.get("afterSequence") ?? "0");
  const afterSequence = Number.isFinite(parsedAfter) && parsedAfter >= 0
    ? Math.floor(parsedAfter)
    : 0;
  if (!baseUrl || !token || !MINT_PATTERN.test(mint)) return unavailable();

  const headers: Record<string, string> = {
    Accept: "text/event-stream",
    "x-public-service-token": token,
  };
  const lastEventId = request.headers.get("last-event-id");
  if (lastEventId) headers["Last-Event-ID"] = lastEventId;
  const capacity = acquirePublicSseCapacity();
  if (!capacity) return publicSseCapacityExceededResponse();

  try {
    const upstreamUrl = new URL(
      `${baseUrl}/api/public/v1/tokens/${encodeURIComponent(mint)}/chart/stream`,
    );
    upstreamUrl.searchParams.set("afterSequence", String(afterSequence));
    const response = await fetch(upstreamUrl, {
      method: "GET",
      headers,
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
    { detail: "market candle stream unavailable" },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "1",
      },
    },
  );
}
