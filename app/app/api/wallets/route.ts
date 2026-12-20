import { type NextRequest, NextResponse } from "next/server";

import { publicApiFetchOrNull } from "@/lib/api";
import type { JsonObject } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim().slice(0, 120) ?? "";
  const requestedPage = Number(request.nextUrl.searchParams.get("page") ?? 1);
  const page = Math.max(1, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1);
  const requestedPageSize = Number(request.nextUrl.searchParams.get("pageSize") ?? 50);
  const pageSize = Math.max(1, Math.min(Number.isFinite(requestedPageSize) ? Math.floor(requestedPageSize) : 50, 50));
  const cursor = request.nextUrl.searchParams.get("cursor")?.trim().slice(0, 512) ?? "";
  const direction = request.nextUrl.searchParams.get("direction") === "previous" ? "previous" : "next";
  const payload = await publicApiFetchOrNull<JsonObject>(
    `/api/public/v1/wallets?chain_ref=solana%3Amainnet&page=${page}&pageSize=${pageSize}${query ? `&q=${encodeURIComponent(query)}` : ""}${cursor ? `&cursor=${encodeURIComponent(cursor)}&direction=${direction}` : ""}`,
    { revalidateSeconds: 15, staleIfErrorSeconds: 900, timeoutMs: 12_000 },
  );
  return payload
    ? NextResponse.json(payload, {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=15, stale-while-revalidate=120",
          "X-Content-Type-Options": "nosniff",
        },
      })
    : NextResponse.json(
        { detail: "public wallet search is temporarily unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
}
