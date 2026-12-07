import { type NextRequest, NextResponse } from "next/server";
import { isAllowedPublicRoute } from "@/lib/routes";
import {
  constantTimeEqual,
  passwordMatches,
  protectedAccessConfig,
  protectedAccessMode,
  protectedRequestHostname,
  PROTECTED_SESSION_COOKIE,
  protectedSessionToken,
} from "@/lib/protected-access";

export async function proxy(request: NextRequest) {
  const accessResponse = await enforceProtectedAccess(request);
  if (accessResponse) {
    return accessResponse;
  }
  if (isHoldingPageRoute(request) || isHoldingPageAsset(request)) {
    return NextResponse.next({ headers: protectedHeaders() });
  }
  if (isUnauthenticatedRoute(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  const developmentDesignLab =
    process.env.NODE_ENV === "development"
    && (
      request.nextUrl.pathname === "/design-system"
      || request.nextUrl.pathname.startsWith("/design-system/")
    );
  if (!developmentDesignLab && !isAllowedPublicRoute(request.nextUrl.pathname)) {
    const boundaryHeaders = {
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    };
    // The allowlist still refuses the address; only the answer changes. A
    // browser gets the designed boundary page (rendered by /route-unavailable,
    // which calls notFound(), so the status stays 404 and the requested route
    // is never reached). Machine clients keep the bare empty 404.
    if (request.method === "GET" && request.headers.get("accept")?.includes("text/html")) {
      return NextResponse.rewrite(new URL("/route-unavailable", request.url), {
        status: 404,
        headers: boundaryHeaders,
      });
    }
    return new NextResponse(null, { status: 404, headers: boundaryHeaders });
  }
  const response = NextResponse.next();
  const accessMode = accessModeForRequest(request);
  if (accessMode !== "public" || /^\/(alpha-threads|reports|journal-brain)(?:\/|$)/.test(request.nextUrl.pathname)) {
    for (const [key, value] of Object.entries(protectedHeaders())) response.headers.set(key, value);
    return response;
  }
  if (request.method === "GET" && isEdgeCacheableHtml(request.nextUrl.pathname)) {
    response.headers.set(
      "Cache-Control",
      "public, s-maxage=30, stale-while-revalidate=120",
    );
  }
  return response;
}

async function enforceProtectedAccess(request: NextRequest): Promise<NextResponse | null> {
  if (request.nextUrl.pathname === "/ready") {
    return null;
  }

  const accessMode = accessModeForRequest(request);
  if (accessMode === "public") {
    return null;
  }

  const config = protectedAccessConfig();
  if (!config.configured) {
    return new NextResponse("Protected access is not configured", {
      status: 503,
      headers: protectedHeaders(),
    });
  }

  const credentials = basicCredentials(request.headers.get("authorization"));
  const basicAuthorized = Boolean(credentials)
    && constantTimeEqual(credentials?.username || "", config.username)
    && await passwordMatches(credentials?.password || "", config.passwordHash);
  const sessionToken = request.cookies.get(PROTECTED_SESSION_COOKIE)?.value || "";
  const sessionAuthorized = constantTimeEqual(
    sessionToken,
    await protectedSessionToken(config.username, config.passwordHash),
  );
  if (basicAuthorized || sessionAuthorized) return null;

  if (
    isHoldingPageRoute(request)
    || isHoldingPageAsset(request)
    || isPublicLegalPage(request)
    || isUnauthenticatedRoute(request.nextUrl.pathname)
  ) return null;

  if (request.method === "GET" && request.headers.get("accept")?.includes("text/html")) {
    const target = new URL(isHoldingPageHost(request) ? "/coming-soon" : "/login", request.url);
    if (!isHoldingPageHost(request)) {
      target.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    }
    return NextResponse.redirect(target, { status: 307, headers: protectedHeaders() });
  }

  return new NextResponse("Authentication required", {
    status: 401,
    headers: protectedHeaders({ "WWW-Authenticate": 'Basic realm="DALPHA", charset="UTF-8"' }),
  });
}

function accessModeForRequest(request: NextRequest): string {
  return protectedAccessMode(request.headers.get("host"));
}

function isHoldingPageHost(request: NextRequest): boolean {
  const hostname = requestHostname(request);
  return hostname === "dalpha.example" || hostname === "www.dalpha.example";
}

function requestHostname(request: NextRequest): string {
  return protectedRequestHostname(request.headers.get("host"));
}

function isHoldingPageRoute(request: NextRequest): boolean {
  return isHoldingPageHost(request)
    && request.nextUrl.pathname === "/coming-soon"
    && (request.method === "GET" || request.method === "HEAD");
}

function isHoldingPageAsset(request: NextRequest): boolean {
  return isHoldingPageHost(request)
    && request.nextUrl.pathname === "/dalpha-social-preview.svg"
    && (request.method === "GET" || request.method === "HEAD");
}

// X links to the privacy policy and terms from its sign-in consent screen, so
// they open without the preview password on every host. They still pass the
// route allowlist and keep the protected (no-store, noindex) headers.
function isPublicLegalPage(request: NextRequest): boolean {
  return /^\/(privacy|terms)\/?$/.test(request.nextUrl.pathname)
    && (request.method === "GET" || request.method === "HEAD");
}

function isUnauthenticatedRoute(pathname: string) {
  return pathname === "/login"
    || pathname === "/api/auth/login"
    || pathname === "/api/auth/logout";
}

function basicCredentials(value: string | null): { username: string; password: string } | null {
  if (!value?.startsWith("Basic ")) {
    return null;
  }
  try {
    const decoded = atob(value.slice(6));
    const separator = decoded.indexOf(":");
    if (separator < 1) {
      return null;
    }
    return { username: decoded.slice(0, separator), password: decoded.slice(separator + 1) };
  } catch {
    return null;
  }
}

function protectedHeaders(extra: Record<string, string> = {}): HeadersInit {
  return {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    ...extra,
  };
}

function isEdgeCacheableHtml(pathname: string): boolean {
  // Shared indexes may use a bounded edge cache.
  return pathname === "/"
    || pathname === "/feed"
    || pathname === "/leaderboard"
    || pathname === "/wallets";
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|chain-marks/|icon.svg|dalpha-mark.svg|dalpha-social-preview.svg|gmgn-logo.svg|dexscreener-logo.svg|solscan-logo.svg|solscan-logo-light.svg|etherscan-logo.svg|etherscan-logo-light.svg|bscscan-logo.svg|bscscan-logo-light.svg|basescan-logo.svg|basescan-logo-light.svg|blockscout-logo.svg|blockscout-logo-light.svg|favicon.ico|dalpha-notifications-sw.js).*)"],
};
