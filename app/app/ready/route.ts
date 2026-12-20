export async function GET() {
  const gitSha = process.env.APP_GIT_SHA?.trim() || "unknown";
  const slot = process.env.RELEASE_SLOT?.trim() || "none";
  const component = process.env.RELEASE_COMPONENT?.trim() || "public";

  let upstream: Record<string, unknown> | null = null;
  const gateway = process.env.PUBLIC_GATEWAY_BASE_URL?.trim();
  if (gateway) {
    try {
      const response = await fetch(`${gateway.replace(/\/$/, "")}/ready`, {
        cache: "no-store",
        signal: AbortSignal.timeout(3_000),
      });
      if (response.ok) upstream = await response.json() as Record<string, unknown>;
    } catch {
      upstream = null;
    }
  }

  return Response.json(
    {
      ok: true,
      service: "dalpha-public",
      component,
      gitSha,
      slot,
      buildTime: process.env.BUILD_TIMESTAMP?.trim() || "unknown",
      contractVersion: "public-ui-v3",
      boundary: "public-only",
      upstream,
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "X-Release-SHA": gitSha,
        "X-Release-Slot": slot,
        "X-Release-Component": component,
      },
    },
  );
}
