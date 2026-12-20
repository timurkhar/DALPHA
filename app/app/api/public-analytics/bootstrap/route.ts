import {
  configuredPublicAnalyticsDomain,
  configuredPublicAnalyticsWebsiteId,
  PUBLIC_ANALYTICS_ORIGIN,
} from "@/lib/public-analytics-config";

export const dynamic = "force-dynamic";

const SCRIPT_HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=300",
  "Content-Type": "application/javascript; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
};

export function GET() {
  const websiteId = configuredPublicAnalyticsWebsiteId();
  const domain = configuredPublicAnalyticsDomain();
  if (!websiteId || !domain) {
    return new Response("/* DALPHA public analytics is not configured. */\n", { headers: SCRIPT_HEADERS });
  }

  const source = `(() => {
  const normalizePath = (raw) => {
    let path = raw;
    try { path = new URL(raw, window.location.origin).pathname; } catch { path = String(raw || '').split(/[?#]/, 1)[0]; }
    const routes = [
      [/^\\/accounts\\/[^/]+\\/?$/, '/accounts/[handle]'],
      [/^\\/alpha-threads\\/[^/]+\\/?$/, '/alpha-threads/[slug]'],
      [/^\\/chains\\/robinhood\\/tokens\\/[^/]+\\/?$/, '/chains/robinhood/tokens/[address]'],
      [/^\\/journal-brain\\/[^/]+\\/?$/, '/journal-brain/[publicSlug]'],
      [/^\\/narratives\\/[^/]+\\/?$/, '/narratives/[key]'],
      [/^\\/reports\\/[^/]+\\/?$/, '/reports/[publicSlug]'],
      [/^\\/ticker\\/[^/]+\\/?$/, '/ticker/[identifier]'],
      [/^\\/tokens\\/[^/]+\\/?$/, '/tokens/[identifier]'],
      [/^\\/wallets\\/[^/]+\\/[^/]+\\/?$/, '/wallets/[chainRef]/[address]'],
    ];
    if (!path.startsWith('/') || path.startsWith('/design-system')) return null;
    for (const [pattern, template] of routes) if (pattern.test(path)) return template;
    return path.length > 1 ? path.replace(/\\/$/, '') : '/';
  };
  window.dalphaBeforeAnalyticsSend = (_type, payload) => {
    if (!payload || typeof payload !== 'object') return null;
    const url = normalizePath(payload.url || window.location.pathname);
    if (!url) return null;
    const clean = { ...payload, url };
    delete clean.id;
    delete clean.title;
    delete clean.referrer;
    return clean;
  };
  const script = document.createElement('script');
  script.defer = true;
  script.src = ${JSON.stringify(`${PUBLIC_ANALYTICS_ORIGIN}/script.js`)};
  script.dataset.websiteId = ${JSON.stringify(websiteId)};
  script.dataset.domains = ${JSON.stringify(domain)};
  script.dataset.autoPageview = 'false';
  script.dataset.autoTrack = 'true';
  script.dataset.beforeSend = 'dalphaBeforeAnalyticsSend';
  script.dataset.doNotTrack = 'true';
  script.dataset.excludeHash = 'true';
  script.dataset.excludeSearch = 'true';
  script.dataset.performance = 'false';
  script.addEventListener('load', () => window.dispatchEvent(new Event('dalpha:analytics-ready')));
  document.head.appendChild(script);
})();\n`;

  return new Response(source, { headers: SCRIPT_HEADERS });
}
