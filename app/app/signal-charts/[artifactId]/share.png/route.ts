import { NextResponse } from "next/server";

const ARTIFACT_RE = /^sch_[a-f0-9]{32}$/;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  const { artifactId } = await params;
  if (!ARTIFACT_RE.test(artifactId)) {
    return NextResponse.json({ detail: "not found" }, { status: 404 });
  }
  const baseUrl = (process.env.PUBLIC_GATEWAY_BASE_URL ?? "").replace(/\/$/, "");
  const token = process.env.PUBLIC_GATEWAY_SERVICE_TOKEN ?? "";
  if (!baseUrl || !token) {
    return NextResponse.json({ detail: "unavailable" }, { status: 503 });
  }
  try {
    const response = await fetch(
      `${baseUrl}/api/public/v1/signal-charts/${artifactId}/share.png`,
      {
        headers: {
          Accept: "image/png",
          "x-public-service-token": token,
        },
        cache: "force-cache",
      },
    );
    if (!response.ok) {
      return NextResponse.json(
        { detail: response.status === 404 ? "not found" : "unavailable" },
        { status: response.status === 404 ? 404 : 503 },
      );
    }
    const image = await response.arrayBuffer();
    if (image.byteLength > 2_000_000) {
      return NextResponse.json({ detail: "unavailable" }, { status: 503 });
    }
    return new NextResponse(image, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ detail: "unavailable" }, { status: 503 });
  }
}
