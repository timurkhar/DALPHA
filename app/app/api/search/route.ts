import { type NextRequest, NextResponse } from "next/server";
import { publicApiFetchOrNull } from "@/lib/api";
import type { JsonObject } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const requestedLimit = Number(request.nextUrl.searchParams.get("limit") ?? 12);
  const limit = Math.max(1, Math.min(Number.isFinite(requestedLimit) ? requestedLimit : 12, 20));
  if (query.length < 2) {
    return NextResponse.json({
      contract: "public_search_v1",
      schemaVersion: 1,
      availability: "available",
      count: 0,
      items: [],
    });
  }
  const payload = await publicApiFetchOrNull<JsonObject>(
    `/api/public/v1/search?q=${encodeURIComponent(query.slice(0, 120))}&limit=${limit}`,
    { revalidateSeconds: 15, timeoutMs: 5_000 },
  );
  return payload
    ? NextResponse.json(payload, {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=15, stale-while-revalidate=120",
          "X-Content-Type-Options": "nosniff",
        },
      })
    : NextResponse.json(
        { detail: "public search is temporarily unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
}
