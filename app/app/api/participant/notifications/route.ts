import { NextResponse } from "next/server";

// The loopback mock runs without a participant or an OAuth session.
export function GET() {
  return NextResponse.json({ items: [] }, { headers: { "Cache-Control": "no-store" } });
}
