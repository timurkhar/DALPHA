import { NextResponse } from "next/server";

import { publicApiFetchResult } from "@/lib/api";
import type { JsonObject } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await publicApiFetchResult<JsonObject>(
    "/api/public/v1/rewards",
    { revalidateSeconds: 10, staleIfErrorSeconds: 120, timeoutMs: 5_000 },
  );
  if (result.state !== "ok") {
    return NextResponse.json(
      { detail: "public rewards are temporarily unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(result.data, {
    headers: {
      "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
