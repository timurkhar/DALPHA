import { NextResponse } from "next/server";

export const PUBLIC_SURFACE_GATE_CONTRACT = "public_surface_gate_v1";

// PUBLIC_TOKEN_BOARD_LAUNCH_MODE activates the UI route only. These two flags
// are the activation owners for the data path and mirror the read-API settings
// public_token_board_api_enabled / public_token_chart_api_enabled, so one flag
// per lane governs both layers and a frozen lane cannot be reached by calling
// the route handler directly. Anything other than the exact string "true"
// stays closed, including an unset variable.
function enabled(value: string | undefined): boolean {
  return value === "true";
}

export function isTokenBoardPublicApiEnabled(): boolean {
  return enabled(process.env.PUBLIC_TOKEN_BOARD_API_ENABLED);
}

export function isTokenChartPublicApiEnabled(): boolean {
  return enabled(process.env.PUBLIC_TOKEN_CHART_API_ENABLED);
}

// Never cacheable: a frozen lane must not leave a 404 in a shared cache that
// outlives the reopen.
export function publicSurfaceDisabledResponse(surface: string): NextResponse {
  return NextResponse.json(
    { contract: PUBLIC_SURFACE_GATE_CONTRACT, surface, reason: "surface_disabled" },
    {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
