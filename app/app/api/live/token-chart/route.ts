import { type NextRequest, NextResponse } from "next/server";

import { numberValue, objectValue, textValue } from "@/lib/contracts";
import {
  isTokenChartPublicApiEnabled,
  publicSurfaceDisabledResponse,
} from "@/lib/public-surface-gate";

export const dynamic = "force-dynamic";

const MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CACHE_CONTROL = "public, s-maxage=10, stale-while-revalidate=60";

export async function GET(request: NextRequest) {
  if (!isTokenChartPublicApiEnabled()) return publicSurfaceDisabledResponse("token-chart");
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  const mint = (request.nextUrl.searchParams.get("mint") ?? "").trim();
  if (!baseUrl || !token || !MINT_PATTERN.test(mint)) return unavailable();

  const limit = boundedInteger(request.nextUrl.searchParams.get("limit"), 30, 2_000, 2_000);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_000);
  try {
    const upstreamUrl = new URL(
      `${baseUrl}/api/public/v1/tokens/${encodeURIComponent(mint)}/chart`,
    );
    upstreamUrl.searchParams.set("limit", String(limit));
    const upstream = await fetch(upstreamUrl, {
      headers: {
        Accept: "application/json",
        "x-public-service-token": token,
      },
      cache: "no-store",
      signal: controller.signal,
    });
    const payload = objectValue(await upstream.json().catch(() => null));
    const sequence = numberValue(payload.sequence);
    if (
      !upstream.ok
      || textValue(payload.contract) !== "public_token_chart_v1"
      || numberValue(payload.schemaVersion) !== 1
      || textValue(payload.mint) !== mint
      || sequence === null
      || !Number.isInteger(sequence)
      || !Array.isArray(payload.flow)
    ) return unavailable();

    const etag = `"token-chart-${mint}-${sequence}"`;
    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: responseHeaders(etag) });
    }
    return NextResponse.json(payload, { headers: responseHeaders(etag) });
  } catch {
    return unavailable();
  } finally {
    clearTimeout(timeout);
  }
}

function responseHeaders(etag: string) {
  return {
    "Cache-Control": CACHE_CONTROL,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  };
}

function unavailable() {
  return NextResponse.json(
    { contract: "public_token_chart_unavailable_v1", reason: "snapshot_unavailable" },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "10",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

function boundedInteger(
  value: string | null,
  minimum: number,
  maximum: number,
  fallback: number,
) {
  const parsed = Number(value);
  return Number.isInteger(parsed)
    ? Math.max(minimum, Math.min(maximum, parsed))
    : fallback;
}
