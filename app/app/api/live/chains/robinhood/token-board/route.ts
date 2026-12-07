import { type NextRequest, NextResponse } from "next/server";

import { parseRobinhoodTokenBoard } from "@/lib/robinhood-market-contract";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (process.env.ROBINHOOD_TOKEN_BOARD_PUBLIC_ENABLED !== "true") return unavailable("disabled");
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  if (!baseUrl || !token) return unavailable("not_configured");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3_000);
  try {
    const upstream = await fetch(`${baseUrl}/api/public/v1/chains/robinhood/token-board/snapshot`, {
      headers: { Accept: "application/json", "x-public-service-token": token },
      cache: "no-store",
      signal: controller.signal,
    });
    const board = parseRobinhoodTokenBoard(await upstream.json().catch(() => null));
    if (!upstream.ok || !board) return unavailable("upstream_unavailable");
    const etag = `"rh-token-board-${board.producerSequence}"`;
    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: responseHeaders(etag) });
    }
    return NextResponse.json(board, { headers: responseHeaders(etag) });
  } catch {
    return unavailable("upstream_unavailable");
  } finally {
    clearTimeout(timeout);
  }
}

function responseHeaders(etag: string) {
  return { "Cache-Control": "public, max-age=0, s-maxage=1", ETag: etag, "X-Content-Type-Options": "nosniff" };
}

function unavailable(reason: string) {
  return NextResponse.json({ contract: "robinhood_token_board_unavailable_v1", reason }, {
    status: 503,
    headers: { "Cache-Control": "no-store", "Retry-After": "2", "X-Content-Type-Options": "nosniff" },
  });
}
