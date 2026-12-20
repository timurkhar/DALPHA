import "server-only";

export const PUBLIC_ANALYTICS_ORIGIN = "https://analytics.dalpha.example";

const PUBLIC_ANALYTICS_WEBSITE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function configuredPublicAnalyticsWebsiteId(): string | null {
  const value = process.env.PUBLIC_ANALYTICS_WEBSITE_ID?.trim() ?? "";
  return PUBLIC_ANALYTICS_WEBSITE_ID.test(value) ? value : null;
}

export function configuredPublicAnalyticsDomain(): string | null {
  const value = process.env.PUBLIC_SITE_URL?.trim() ?? "";
  try {
    const hostname = new URL(value || "https://dalpha.example").hostname.toLowerCase();
    return hostname === "dalpha.example" || hostname.endsWith(".dalpha.example") || hostname.endsWith(".preview.dalpha.example")
      ? hostname
      : null;
  } catch {
    return null;
  }
}
