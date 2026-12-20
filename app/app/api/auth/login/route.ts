import { type NextRequest, NextResponse } from "next/server";
import {
  constantTimeEqual,
  passwordMatches,
  protectedAccessConfig,
  PROTECTED_SESSION_COOKIE,
  PROTECTED_SESSION_MAX_AGE_SECONDS,
  protectedSessionToken,
} from "@/lib/protected-access";

export async function POST(request: NextRequest) {
  const config = protectedAccessConfig();
  if (!config.configured) {
    return new NextResponse("Protected access is not configured", {
      status: 503,
      headers: protectedHeaders(),
    });
  }

  const form = await request.formData();
  const username = String(form.get("username") || "");
  const password = String(form.get("password") || "");
  const valid = constantTimeEqual(username, config.username)
    && await passwordMatches(password, config.passwordHash);
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));

  if (!valid) {
    const target = new URL("/login", publicRequestOrigin(request));
    target.searchParams.set("error", "invalid");
    target.searchParams.set("next", next);
    return NextResponse.redirect(target, { status: 303, headers: protectedHeaders() });
  }

  const response = NextResponse.redirect(new URL(next, publicRequestOrigin(request)), {
    status: 303,
    headers: protectedHeaders(),
  });
  response.cookies.set({
    name: PROTECTED_SESSION_COOKIE,
    value: await protectedSessionToken(config.username, config.passwordHash),
    httpOnly: true,
    maxAge: PROTECTED_SESSION_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: true,
  });
  return response;
}

function publicRequestOrigin(request: NextRequest) {
  const forwardedHost = firstForwardedValue(request.headers.get("x-forwarded-host"));
  const requestHost = forwardedHost || firstForwardedValue(request.headers.get("host"));
  const forwardedProto = firstForwardedValue(request.headers.get("x-forwarded-proto"));
  const protocol = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : "https";

  if (requestHost && isAllowedPublicHost(requestHost)) {
    return `${protocol}://${requestHost}`;
  }

  const configuredSite = process.env.PUBLIC_SITE_URL?.trim();
  if (configuredSite) {
    try {
      return new URL(configuredSite).origin;
    } catch {
      // Fall through to the request origin for local development.
    }
  }
  return request.nextUrl.origin;
}

function firstForwardedValue(value: string | null) {
  return value?.split(",", 1)[0]?.trim() || "";
}

function isAllowedPublicHost(value: string) {
  const hostname = value.toLowerCase().replace(/:\d+$/, "");
  return hostname === "preview.dalpha.example"
    || hostname === "dalpha.example"
    || hostname === "www.dalpha.example"
    || hostname === "localhost"
    || hostname === "127.0.0.1";
}

function safeNextPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

function protectedHeaders(): HeadersInit {
  return {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  };
}
