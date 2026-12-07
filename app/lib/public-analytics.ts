export const PUBLIC_ANALYTICS_BOOTSTRAP_PATH = "/api/public-analytics/bootstrap";

const DYNAMIC_PUBLIC_ROUTES: ReadonlyArray<[RegExp, string]> = [
  [/^\/accounts\/[^/]+\/?$/, "/accounts/[handle]"],
  [/^\/alpha-threads\/[^/]+\/?$/, "/alpha-threads/[slug]"],
  [/^\/chains\/robinhood\/tokens\/[^/]+\/?$/, "/chains/robinhood/tokens/[address]"],
  [/^\/journal-brain\/[^/]+\/?$/, "/journal-brain/[publicSlug]"],
  [/^\/narratives\/[^/]+\/?$/, "/narratives/[key]"],
  [/^\/reports\/[^/]+\/?$/, "/reports/[publicSlug]"],
  [/^\/ticker\/[^/]+\/?$/, "/ticker/[identifier]"],
  [/^\/tokens\/[^/]+\/?$/, "/tokens/[identifier]"],
  [/^\/wallets\/[^/]+\/[^/]+\/?$/, "/wallets/[chainRef]/[address]"],
];

export function normalizePublicAnalyticsPath(rawPath: string): string | null {
  let pathname = rawPath;
  try {
    pathname = new URL(rawPath, "https://dalpha.example").pathname;
  } catch {
    pathname = rawPath.split(/[?#]/, 1)[0];
  }

  if (!pathname.startsWith("/") || pathname.startsWith("/design-system")) return null;
  for (const [pattern, template] of DYNAMIC_PUBLIC_ROUTES) {
    if (pattern.test(pathname)) return template;
  }
  return pathname.length > 1 ? pathname.replace(/\/$/, "") : "/";
}

export function publicAnalyticsSurface(pathname: string): string | null {
  const normalized = normalizePublicAnalyticsPath(pathname);
  if (!normalized) return null;
  if (normalized === "/") return "overview";
  return normalized.split("/", 2)[1]?.replace(/[^a-z0-9-]/gi, "-") || "overview";
}
