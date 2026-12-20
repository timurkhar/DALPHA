import { type NextRequest, NextResponse } from "next/server";

import { parseRobinhoodCandleView } from "@/lib/robinhood-market-contract";

export const dynamic = "force-dynamic";
const ADDRESS = /^0x[a-f0-9]{40}$/;

export async function GET(request: NextRequest, context: { params: Promise<{ address: string }> }) {
  if (process.env.ROBINHOOD_TOKEN_BOARD_PUBLIC_ENABLED !== "true") return unavailable();
  const address = (await context.params).address.toLowerCase();
  if (!ADDRESS.test(address)) return NextResponse.json({ detail: "invalid Robinhood address" }, { status: 422 });
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  if (!baseUrl || !token) return unavailable();
  const query = new URLSearchParams();
  for (const name of ["quote", "from", "to", "limit"]) {
    const value = request.nextUrl.searchParams.get(name);
    if (value) query.set(name, value.slice(0, 200));
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_000);
  try {
    const suffix = query.size ? `?${query}` : "";
    const upstream = await fetch(`${baseUrl}/api/public/v1/chains/robinhood/tokens/${address}/chart${suffix}`, {
      headers: { Accept: "application/json", "x-public-service-token": token },
      cache: "no-store",
      signal: controller.signal,
    });
    const chart = parseRobinhoodCandleView(await upstream.json().catch(() => null), address);
    if (!upstream.ok || !chart) return unavailable();
    return NextResponse.json(chart, { headers: { "Cache-Control": "public, max-age=0, s-maxage=2", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return unavailable();
  } finally {
    clearTimeout(timeout);
  }
}

function unavailable() {
  return NextResponse.json({ contract: "robinhood_candle_unavailable_v1" }, {
    status: 503,
    headers: { "Cache-Control": "no-store", "Retry-After": "2" },
  });
}
