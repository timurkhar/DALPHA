import { NextResponse } from "next/server";
import { publicApiFetchResult } from "@/lib/api";
import type { JsonObject } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await publicApiFetchResult<JsonObject>("/api/public/v1/social-links", {
    revalidateSeconds: 10, staleIfErrorSeconds: 0, timeoutMs: 3_000,
  });
  if (result.state !== "ok") {
    return NextResponse.json({ detail: "public social links are temporarily unavailable" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
  return NextResponse.json(result.data, {
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
