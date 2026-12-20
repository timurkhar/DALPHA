import { type NextRequest, NextResponse } from "next/server";

import {
  isTokenBoardPublicApiEnabled,
  publicSurfaceDisabledResponse,
} from "@/lib/public-surface-gate";
import type { PublicTokenBoardView } from "@/lib/token-board-contract";

export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=0, s-maxage=1";

export async function GET(request: NextRequest) {
  if (!isTokenBoardPublicApiEnabled()) return publicSurfaceDisabledResponse("token-board");
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  if (!baseUrl || !token) {
    return unavailable();
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2_000);
  try {
    const response = await fetch(`${baseUrl}/api/public/v1/token-board/snapshot`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "x-public-service-token": token,
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return unavailable();
    const board = await response.json().catch(() => null) as PublicTokenBoardView | null;
    if (
      board?.contract !== "public_token_board_view_v2"
      || board.schemaVersion !== 2
      || !Number.isInteger(board.sequence)
    ) {
      return unavailable();
    }
    const etag = `"token-board-${board.sequence}"`;
    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: responseHeaders(etag),
      });
    }
    return NextResponse.json(board, {
      headers: responseHeaders(etag),
    });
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
    {
      contract: "public_token_board_unavailable_v1",
      reason: "realtime_snapshot_unavailable",
    },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "1",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
