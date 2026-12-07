import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = path.dirname(fileURLToPath(import.meta.url));
const playwrightDistDir = process.env.PLAYWRIGHT_NEXT_DIST_DIR;
const externalTypecheckComplete =
  process.env.NEXT_BUILD_EXTERNAL_TYPECHECK === "1";
const developmentFontSources =
  process.env.NODE_ENV === "development"
    ? {
        font: " https://fonts.gstatic.com",
        style: " https://fonts.googleapis.com",
      }
    : { font: "", style: "" };
const developmentRuntimeSources =
  process.env.NODE_ENV === "development"
    ? {
        connect: " ws: wss:",
        script: " 'unsafe-eval'",
      }
    : { connect: "", script: "" };

const publicSecurityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "base-uri 'self'",
      `connect-src 'self'${developmentRuntimeSources.connect}`,
      `font-src 'self' data:${developmentFontSources.font}`,
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' data: https:",
      "object-src 'none'",
      `script-src 'self' 'unsafe-inline'${developmentRuntimeSources.script}`,
      `style-src 'self' 'unsafe-inline'${developmentFontSources.style}`,
      process.env.NODE_ENV === "development"
        ? null
        : "upgrade-insecure-requests",
    ]
      .filter((directive): directive is string => directive !== null)
      .join("; "),
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), microphone=()",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
];

const boundedResearchCacheHeaders = [
  {
    key: "Cache-Control",
    value: "public, s-maxage=30, stale-while-revalidate=120",
  },
];

const livePollingCacheHeaders = [
  {
    key: "Cache-Control",
    value: "public, s-maxage=10, stale-while-revalidate=60",
  },
];

const livePollingRoutes = [
  "/api/live/chains/robinhood/token-board",
  "/api/live/chains/robinhood/tokens/:address/chart",
  "/api/live/hot-motion",
  "/api/live/rewards",
  "/api/live/token-board",
  "/api/live/token-chart",
];

const nextConfig: NextConfig = {
  ...(playwrightDistDir ? { distDir: playwrightDistDir } : {}),
  allowedDevOrigins: ["127.0.0.1"],
  output: "standalone",
  devIndicators: false,
  expireTime: 150,
  async headers() {
    return [
      ...livePollingRoutes.map((source) => ({
        source,
        headers: livePollingCacheHeaders,
      })),
      {
        source: "/leaderboard",
        headers: boundedResearchCacheHeaders,
      },
      {
        source: "/journal-brain",
        headers: boundedResearchCacheHeaders,
      },
      {
        source: "/reports",
        headers: boundedResearchCacheHeaders,
      },
      {
        source: "/:path*",
        headers: publicSecurityHeaders,
      },
    ];
  },
  typescript: {
    // The production image runs `npm run public:typecheck` immediately before
    // `next build`. Avoid repeating the same high-memory check inside Next.
    ignoreBuildErrors: externalTypecheckComplete,
  },
  turbopack: {
    root: publicDir,
  },
};

export default nextConfig;
