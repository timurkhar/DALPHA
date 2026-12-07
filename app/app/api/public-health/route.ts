import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PUBLIC_HEALTH_TIMEOUT_MS = 750;

export async function GET() {
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUBLIC_HEALTH_TIMEOUT_MS);
  let online = false;
  try {
    const response = baseUrl
      ? await fetch(`${baseUrl}/ready`, {
          cache: "no-store",
          signal: controller.signal,
        })
      : null;
    online = Boolean(response?.ok);
  } catch {
    online = false;
  } finally {
    clearTimeout(timeout);
  }
  return NextResponse.json(
    { online },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
