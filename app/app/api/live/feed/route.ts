import { NextResponse } from "next/server";

import { publicApiFetchResult } from "@/lib/api";
import type { PublicCollection } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const fresh = incoming.get("fresh") === "1";
  const upstream = new URLSearchParams();
  for (const key of ["limit", "before", "after", "anatomy", "window", "objectKind", "objectKey", "scope"]) {
    const value = incoming.get(key);
    if (value) upstream.set(key, value);
  }
  if (!upstream.has("limit")) upstream.set("limit", "30");
  const result = await publicApiFetchResult<PublicCollection>(
    `/api/public/v1/feed?${upstream.toString()}`,
    { revalidateSeconds: 0, staleIfErrorSeconds: fresh ? 0 : 300, timeoutMs: 5_000 },
  );
  if (result.state !== "ok") {
    return NextResponse.json(
      { detail: "public feed is temporarily unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(result.data, {
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Public-Cache": result.freshness === "stale" ? "stale" : "fresh",
      ...(result.freshness === "stale" ? { Warning: '110 - "Response is stale"' } : {}),
      ...(result.cacheAgeSeconds === undefined ? {} : { Age: String(Math.floor(result.cacheAgeSeconds)) }),
    },
  });
}
