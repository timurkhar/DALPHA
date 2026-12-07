import { NextResponse } from "next/server";

import { publicApiFetchResult } from "@/lib/api";
import type { PublicCollection } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await publicApiFetchResult<PublicCollection>(
    "/api/public/v1/radar/tokens?limit=8",
    { revalidateSeconds: 30, timeoutMs: 4_000 },
  );
  if (result.state !== "ok") {
    return NextResponse.json(
      { detail: "hot motion is temporarily unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(result.data, {
    headers: {
      "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
