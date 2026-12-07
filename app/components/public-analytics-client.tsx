"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { normalizePublicAnalyticsPath, PUBLIC_ANALYTICS_BOOTSTRAP_PATH } from "@/lib/public-analytics";

declare global {
  interface Window {
    umami?: {
      track: (
        value?: ((properties: Record<string, unknown>) => Record<string, unknown>) | string,
        data?: Record<string, boolean | number | string | null>,
      ) => Promise<void>;
    };
  }
}

const ANALYTICS_READY_EVENT = "dalpha:analytics-ready";

export function PublicAnalyticsClient() {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const lastTrackedPath = useRef<string | null>(null);

  useEffect(() => {
    if (pathname === "/login" || pathname === "/coming-soon") return;
    if (document.querySelector("script[data-dalpha-analytics-bootstrap]")) return;
    const script = document.createElement("script");
    script.defer = true;
    script.src = PUBLIC_ANALYTICS_BOOTSTRAP_PATH;
    script.dataset.dalphaAnalyticsBootstrap = "true";
    document.body.appendChild(script);
  }, [pathname]);

  const detectReady = useCallback(() => {
    if (window.umami?.track) setReady(true);
  }, []);

  useEffect(() => {
    detectReady();
    window.addEventListener(ANALYTICS_READY_EVENT, detectReady);
    return () => window.removeEventListener(ANALYTICS_READY_EVENT, detectReady);
  }, [detectReady]);

  useEffect(() => {
    if (!ready || !window.umami?.track) return;
    if (pathname === "/login" || pathname === "/coming-soon") return;
    const normalizedPath = normalizePublicAnalyticsPath(pathname);
    if (!normalizedPath || normalizedPath === lastTrackedPath.current) return;
    lastTrackedPath.current = normalizedPath;
    void window.umami.track((properties) => ({
      ...properties,
      url: normalizedPath,
      title: undefined,
      referrer: undefined,
      id: undefined,
    }));
  }, [pathname, ready]);

  return null;
}
